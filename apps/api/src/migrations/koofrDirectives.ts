import { Logger } from "@nestjs/common"
import {
  type StoredDirectives,
  sum,
  toItemIdentity,
  upsertDirectivesByTarget,
} from "@oboku/shared"
import type createNano from "nano"
import { findAll, retryFn } from "../couch/dbHelpers.js"
import { mapUserDatabases } from "../couch/mapUserDatabases.js"
import { isRecord } from "../http/isRecord.js"
import type { KoofrDirectivesMigrationResponseDto } from "./migration.dto.js"

const logger = new Logger("MigrationService")

type KoofrLibrarySyncDoc = {
  data_v2?: Readonly<Record<string, unknown>>
  directives?: ReadonlyArray<StoredDirectives>
  [field: string]: unknown
}

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string")

/**
 * A `{ mountId, path, directives }` entry of `data_v2.directives`, as an entry
 * of `directives`. `undefined` for a malformed entry or one with no
 * directives.
 */
const toStoredDirectives = (
  connectorId: string,
  entry: unknown,
): StoredDirectives | undefined => {
  if (!isRecord(entry)) return undefined

  const { mountId, path, directives } = entry
  const isWellFormed =
    typeof mountId === "string" &&
    typeof path === "string" &&
    isStringArray(directives)

  if (!isWellFormed || directives.length === 0) return undefined

  const target = toItemIdentity("koofr", {
    connectorId,
    mountId,
    filePath: path,
  })

  return target ? { target, directives } : undefined
}

/**
 * The library sync with the entries of `data_v2.directives` moved to
 * `directives`, each under the identity of its item, in place of the entry
 * that `directives` holds for the same item. It drops a malformed entry.
 *
 * `undefined` for a library sync with no connector: its items have no
 * identity, and it cannot sync.
 */
const toLibrarySyncWithMovedKoofrDirectives = (
  librarySync: KoofrLibrarySyncDoc,
): KoofrLibrarySyncDoc | undefined => {
  const { directives: legacyDirectives, ...data } = librarySync.data_v2 ?? {}
  const { connectorId } = data

  if (typeof connectorId !== "string" || !connectorId) return undefined

  const movedDirectives = Array.isArray(legacyDirectives)
    ? legacyDirectives.flatMap(function toMovedEntry(entry) {
        const storedDirectives = toStoredDirectives(connectorId, entry)

        return storedDirectives ? [storedDirectives] : []
      })
    : []

  return {
    ...librarySync,
    data_v2: data,
    directives: upsertDirectivesByTarget(
      librarySync.directives ?? [],
      movedDirectives,
    ),
  }
}

/**
 * Moves the directives that the Koofr library syncs of one user database
 * store in `data_v2.directives` to `directives`, where the sync reads them.
 * Returns how many library syncs CouchDB updated. A library sync that CouchDB
 * refuses keeps `data_v2.directives` until the next run.
 */
const moveKoofrDirectives = async (
  userDb: Pick<createNano.DocumentScope<unknown>, "find" | "bulk">,
) => {
  const librarySyncs = await findAll(userDb, {
    selector: {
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

  for (const { id, error } of results) {
    if (error !== undefined) {
      logger.warn(
        `CouchDB refused library sync ${id} (${error}), the next run moves its directives`,
      )
    }
  }

  return results.filter((result) => result.error === undefined).length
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
