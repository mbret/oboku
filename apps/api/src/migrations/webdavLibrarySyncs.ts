import { posix } from "node:path"
import {
  toItemIdentity,
  upsertDirectivesByTarget,
  WEBDAV_ROOT_PATH,
} from "@oboku/shared"
import type createNano from "nano"
import {
  type LibrarySyncDoc,
  migrateLibrarySyncs,
  NOT_SHELF_DIRECTIVE,
} from "./librarySyncMigration.js"

/**
 * The path of `directory` from the connector's URL, as the WebDAV client
 * names the folder in a listing: one leading slash, none at the end, and no
 * empty, `.` or `..` segment.
 */
const toWebdavPath = (directory: string) =>
  posix.resolve(WEBDAV_ROOT_PATH, directory)

/**
 * The library sync with its `data_v2.directory` as its pick, or as Everything
 * for the connector's URL, and without `directory`.
 *
 * Before picks, a WebDAV library sync listed the content of its directory:
 * each folder inside it became a shelf, and the directory itself did not. A
 * picked folder becomes a shelf, so the directory gets the `not-shelf`
 * directive, in place of the entry that `directives` holds for it. A library
 * sync with no connector gets no directive: its items have no identity.
 */
const toLibrarySyncWithPickedDirectory = (
  librarySync: LibrarySyncDoc,
): LibrarySyncDoc => {
  const { directory, ...data } = librarySync.data_v2 ?? {}
  const pickedPath =
    typeof directory === "string" ? toWebdavPath(directory) : WEBDAV_ROOT_PATH

  if (pickedPath === WEBDAV_ROOT_PATH) {
    return {
      ...librarySync,
      data_v2: { ...data, everything: true, items: [] },
    }
  }

  const target =
    typeof data.connectorId === "string"
      ? toItemIdentity("webdav", {
          connectorId: data.connectorId,
          filePath: pickedPath,
        })
      : undefined

  return {
    ...librarySync,
    data_v2: { ...data, items: [pickedPath] },
    ...(target && {
      directives: upsertDirectivesByTarget(librarySync.directives ?? [], [
        { target, directives: [NOT_SHELF_DIRECTIVE] },
      ]),
    }),
  }
}

/**
 * Moves the directory that the WebDAV library syncs store in
 * `data_v2.directory` to their picks.
 */
export const migrateWebdavLibrarySyncs = (db: createNano.ServerScope) =>
  migrateLibrarySyncs(db, {
    name: "WebDAV directories to picks",
    type: "webdav",
    legacyField: "directory",
    toMigrated: toLibrarySyncWithPickedDirectory,
  })
