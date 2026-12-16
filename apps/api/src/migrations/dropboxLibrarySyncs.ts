import { Logger } from "@nestjs/common"
import {
  type StoredDirectives,
  sum,
  upsertDirectivesByTarget,
} from "@oboku/shared"
import type createNano from "nano"
import { findAll, retryFn } from "../couch/dbHelpers.js"
import { mapUserDatabases } from "../couch/mapUserDatabases.js"
import type { DropboxLibrarySyncsMigrationResponseDto } from "./migration.dto.js"

const logger = new Logger("MigrationService")

/**
 * The directive that kept the picked folder from being a shelf, as the
 * directives of a library sync stored it when this migration was written.
 */
const NOT_SHELF_DIRECTIVE = "not-shelf"

type DropboxLibrarySyncDoc = {
  data_v2?: Readonly<Record<string, unknown>>
  directives?: ReadonlyArray<StoredDirectives>
  [field: string]: unknown
}

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string")

/**
 * The library sync with its `data_v2.folderId` as a pick of `items`, and
 * without `folderId` and `folderName`.
 *
 * Before picks, a Dropbox library sync listed the content of its folder: each
 * folder inside it became a shelf, and the folder itself did not. A picked
 * folder becomes a shelf, so the folder gets the `not-shelf` directive, in
 * place of the entry that `directives` holds for it.
 */
const toLibrarySyncWithPickedFolder = (
  librarySync: DropboxLibrarySyncDoc,
): DropboxLibrarySyncDoc => {
  const {
    folderId,
    folderName: _folderName,
    ...data
  } = librarySync.data_v2 ?? {}
  const pickedItems = isStringArray(data.items) ? data.items : []
  const pickedFolderId =
    typeof folderId === "string" && folderId !== "" ? folderId : undefined

  if (!pickedFolderId) {
    return { ...librarySync, data_v2: { ...data, items: pickedItems } }
  }

  return {
    ...librarySync,
    data_v2: {
      ...data,
      items: [...new Set([...pickedItems, pickedFolderId])],
    },
    directives: upsertDirectivesByTarget(librarySync.directives ?? [], [
      {
        target: { fileId: pickedFolderId },
        directives: [NOT_SHELF_DIRECTIVE],
      },
    ]),
  }
}

/**
 * Moves the folder that the Dropbox library syncs of one user database store
 * in `data_v2.folderId` to their picks. Returns how many library syncs
 * CouchDB updated. A library sync that CouchDB refuses keeps `folderId` until
 * the next run.
 */
const pickDropboxFolders = async (
  userDb: Pick<createNano.DocumentScope<unknown>, "find" | "bulk">,
) => {
  const librarySyncs = await findAll(userDb, {
    selector: {
      rx_model: "datasource",
      type: "dropbox",
      "data_v2.folderId": { $exists: true },
    },
  })

  if (librarySyncs.length === 0) return 0

  const results = await userDb.bulk({
    docs: librarySyncs.map(toLibrarySyncWithPickedFolder),
  })

  for (const { id, error } of results) {
    if (error !== undefined) {
      logger.warn(
        `CouchDB refused library sync ${id} (${error}), the next run picks its Dropbox folder`,
      )
    }
  }

  return results.filter((result) => result.error === undefined).length
}

/** Runs {@link pickDropboxFolders} on every user database. */
export const migrateDropboxLibrarySyncs = async (
  db: createNano.ServerScope,
): Promise<DropboxLibrarySyncsMigrationResponseDto> => {
  logger.log("Moving the folder of Dropbox library syncs to their picks")

  const librarySyncsUpdatedPerUser = await mapUserDatabases(
    db,
    async function pickUserDropboxFolders({ dbName, email }, progress) {
      const userLibrarySyncsUpdated = await retryFn(
        function pickDropboxFoldersOfUserDb() {
          return pickDropboxFolders(db.use(dbName))
        },
      )

      if (userLibrarySyncsUpdated > 0) {
        logger.log(
          `${progress} ${email}: moved the folder of ${userLibrarySyncsUpdated} Dropbox library sync(s) to their picks`,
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
    `Moved the Dropbox folders: ${usersMigrated} users, ${librarySyncsUpdated} library syncs updated`,
  )

  return { usersMigrated, librarySyncsUpdated }
}
