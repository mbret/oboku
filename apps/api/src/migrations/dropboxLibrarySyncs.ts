import { upsertDirectivesByTarget } from "@oboku/shared"
import type createNano from "nano"
import {
  type LibrarySyncDoc,
  migrateLibrarySyncs,
  NOT_SHELF_DIRECTIVE,
} from "./librarySyncMigration.js"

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
  librarySync: LibrarySyncDoc,
): LibrarySyncDoc => {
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
 * Moves the folder that the Dropbox library syncs store in `data_v2.folderId`
 * to their picks.
 */
export const migrateDropboxLibrarySyncs = (db: createNano.ServerScope) =>
  migrateLibrarySyncs(db, {
    name: "Dropbox folders to picks",
    type: "dropbox",
    legacyField: "folderId",
    toMigrated: toLibrarySyncWithPickedFolder,
  })
