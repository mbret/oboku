import type { Dropbox, files } from "dropbox"
import {
  DROPBOX_ROOT_PATH,
  isFileSupported,
  listDropboxFolder,
  type SynchronizeAbleLibrarySync,
} from "@oboku/shared"
import {
  listPickedSynchronizeAbleItems,
  listSynchronizeAbleTree,
  type SyncEntry,
} from "../plugins/listSynchronizeAbleTree.js"
import { RemoteRequestError } from "../../http/remoteRequestError.js"
import { throwDropboxFailure } from "./dropboxFailure.js"

/** The most requests that a library sync sends to Dropbox at the same time. */
const DROPBOX_SYNC_CONCURRENCY = 4

type DropboxItem = files.FileMetadataReference | files.FolderMetadataReference

type DropboxEntry = DropboxItem | files.DeletedMetadataReference

const isFileOrFolder = (entry: DropboxEntry): entry is DropboxItem =>
  entry[".tag"] !== "deleted"

const listFolder = (dropbox: Dropbox, path: string) =>
  listDropboxFolder(dropbox, path).catch(throwDropboxFailure)

const readDropboxItem = async (dropbox: Dropbox, fileId: string) => {
  const { result } = await dropbox
    .filesGetMetadata({ path: fileId })
    .catch(throwDropboxFailure)

  if (!isFileOrFolder(result)) {
    throw new RemoteRequestError(
      "not-found",
      `Dropbox lists ${fileId} as deleted`,
    )
  }

  return result
}

const toSyncEntry = (
  dropbox: Dropbox,
  item: DropboxItem,
): SyncEntry<"dropbox", DropboxItem> => {
  const fields = { linkData: { fileId: item.id }, name: item.name }

  if (item[".tag"] === "file") {
    return isFileSupported({ name: item.name })
      ? { ...fields, type: "file", modifiedAt: item.server_modified }
      : undefined
  }

  return {
    ...fields,
    type: "folder",
    modifiedAt: new Date().toISOString(),
    listChildren: function listFolderChildren() {
      return listFolder(dropbox, item.id)
    },
  }
}

/**
 * The supported files of Everything, or of the picks in `items`, and under
 * them, in their folders. A folder that holds no supported file is left out.
 * Everything covers the items at the top of the user's Dropbox, and ignores
 * `items`.
 */
export const listDropboxSyncItems = async ({
  dropbox,
  everything,
  items,
}: {
  dropbox: Dropbox
  everything: boolean
  items: ReadonlyArray<string>
}): Promise<SynchronizeAbleLibrarySync<"dropbox">> => {
  function toDropboxSyncEntry(item: DropboxItem) {
    return toSyncEntry(dropbox, item)
  }

  if (everything) {
    return {
      items: await listSynchronizeAbleTree({
        items: await listFolder(dropbox, DROPBOX_ROOT_PATH),
        concurrency: DROPBOX_SYNC_CONCURRENCY,
        toSyncEntry: toDropboxSyncEntry,
      }),
    }
  }

  return {
    items: await listPickedSynchronizeAbleItems({
      picks: items,
      concurrency: DROPBOX_SYNC_CONCURRENCY,
      readPick: function readPickedItem(fileId) {
        return readDropboxItem(dropbox, fileId)
      },
      toPickPath: function toItemPath(item) {
        return item.path_lower
      },
      toSyncEntry: toDropboxSyncEntry,
    }),
  }
}
