import { Logger } from "@nestjs/common"
import {
  type StoredDirectives,
  sum,
  toStoredDirectivesOfLegacyKoofrData,
  withChangedDirectives,
} from "@oboku/shared"
import type createNano from "nano"
import { findAll, retryFn } from "../couch/dbHelpers.js"
import { mapUserDatabases } from "../couch/mapUserDatabases.js"
import type { KoofrDirectivesMigrationResponseDto } from "./migration.dto.js"

const logger = new Logger("MigrationService")

type KoofrLibrarySyncDoc = {
  data_v2?: Readonly<Record<string, unknown>>
  directives?: ReadonlyArray<StoredDirectives>
  [field: string]: unknown
}

/**
 * The library sync with the entries of `data_v2.directives` moved to
 * `directives`, each under the identity of its item. An entry of
 * `data_v2.directives` replaces the entry that `directives` holds for the
 * same item: once the migration has run, only an older app version writes
 * `data_v2.directives`, when the user changes a directive there.
 *
 * `undefined` for a library sync with no connector: its items have no
 * identity, and it cannot sync.
 */
const toLibrarySyncWithMovedKoofrDirectives = (
  librarySync: KoofrLibrarySyncDoc,
): KoofrLibrarySyncDoc | undefined => {
  const { directives: _legacyDirectives, ...data } = librarySync.data_v2 ?? {}

  if (!data.connectorId) return undefined

  return {
    ...librarySync,
    data_v2: data,
    directives: withChangedDirectives(
      librarySync.directives ?? [],
      toStoredDirectivesOfLegacyKoofrData(librarySync.data_v2),
    ),
  }
}

const MAX_MOVE_RUNS = 10

const isConflict = ({ error }: createNano.DocumentBulkResponse) =>
  error === "conflict"

/**
 * Moves the directives that the Koofr library syncs of one user database
 * store in `data_v2.directives` to `directives`, where the sync reads them for
 * every source. `selector` narrows the library syncs. Returns how many library
 * syncs CouchDB updated.
 *
 * CouchDB refuses a library sync that changed after the move read it. The move
 * then reads the library syncs that still hold `data_v2.directives` again, up
 * to {@link MAX_MOVE_RUNS} runs.
 */
export const moveKoofrDirectives = async (
  userDb: Pick<createNano.DocumentScope<unknown>, "find" | "bulk">,
  selector: createNano.MangoSelector = {},
) => {
  const moveRemainingDirectives = async (
    remainingRuns: number,
  ): Promise<number> => {
    const librarySyncs = await findAll(userDb, {
      selector: {
        ...selector,
        rx_model: "datasource",
        type: "koofr",
        "data_v2.directives": { $exists: true },
      },
    })
    const docs = librarySyncs.flatMap(function toMigratedDoc(librarySync) {
      const migrated = toLibrarySyncWithMovedKoofrDirectives(librarySync)

      return migrated ? [migrated] : []
    })

    if (docs.length === 0) return 0

    const results = await userDb.bulk({ docs })
    const movedCount = results.filter(
      (result) => result.error === undefined,
    ).length
    const willMoveAgain = remainingRuns > 1 && results.some(isConflict)
    const resultsRefusedForGood = results.filter(
      function isRefusedForGood(result) {
        return (
          result.error !== undefined && !(willMoveAgain && isConflict(result))
        )
      },
    )

    for (const { id, error } of resultsRefusedForGood) {
      logger.warn(
        `CouchDB refused library sync ${id} (${error}), the next run moves its directives`,
      )
    }

    return willMoveAgain
      ? movedCount + (await moveRemainingDirectives(remainingRuns - 1))
      : movedCount
  }

  return moveRemainingDirectives(MAX_MOVE_RUNS)
}

/** Runs {@link moveKoofrDirectives} on every user database. */
export const migrateKoofrDirectives = async (
  db: createNano.ServerScope,
): Promise<KoofrDirectivesMigrationResponseDto> => {
  logger.log("Moving the directives of Koofr library syncs to directives")

  const librarySyncsUpdatedPerUser = await mapUserDatabases(
    db,
    async function moveUserKoofrDirectives({ dbName, email }, progress) {
      const userLibrarySyncsUpdated = await retryFn(
        function moveKoofrDirectivesOfUserDb() {
          return moveKoofrDirectives(db.use(dbName))
        },
      )

      if (userLibrarySyncsUpdated > 0) {
        logger.log(
          `${progress} ${email}: moved the directives of ${userLibrarySyncsUpdated} Koofr library sync(s)`,
        )
      }

      return userLibrarySyncsUpdated
    },
  )
  const usersMigrated = librarySyncsUpdatedPerUser.filter(
    (count) => count > 0,
  ).length
  const librarySyncsUpdated = sum(librarySyncsUpdatedPerUser)

  logger.log(
    `Moved the Koofr directives: ${usersMigrated} users, ${librarySyncsUpdated} library syncs updated`,
  )

  return { usersMigrated, librarySyncsUpdated }
}
