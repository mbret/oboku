import type { Dropbox, files } from "dropbox"
import { isFileSupported, type SynchronizeAbleLibrarySync } from "@oboku/shared"
import {
  listPickedSynchronizeAbleItems,
  listSynchronizeAbleTree,
  type SyncEntry,
} from "../plugins/listSynchronizeAbleTree.js"
import { RemoteRequestError } from "../../http/remoteRequestError.js"
import { throwDropboxFailure } from "./dropboxFailure.js"

/** The most requests that a library sync sends to Dropbox at the same time. */
const DROPBOX_SYNC_CONCURRENCY = 4

/** The top of the user's Dropbox, as `files/list_folder` names it. */
const DROPBOX_ROOT_PATH = ""

type DropboxItem = files.FileMetadataReference | files.FolderMetadataReference

type DropboxEntry = DropboxItem | files.DeletedMetadataReference

const isFileOrFolder = (entry: DropboxEntry): entry is DropboxItem =>
  entry[".tag"] !== "deleted"

/** The files and folders in the folder at `path`, every page of them. */
const listDropboxFolder = async (dropbox: Dropbox, path: string) => {
  const listPagesFrom = async (
    page: files.ListFolderResult,
  ): Promise<DropboxEntry[]> => {
    if (!page.has_more) return page.entries

    const { result: nextPage } = await dropbox
      .filesListFolderContinue({ cursor: page.cursor })
      .catch(throwDropboxFailure)

    return [...page.entries, ...(await listPagesFrom(nextPage))]
  }

  const { result: firstPage } = await dropbox
    .filesListFolder({ path, include_non_downloadable_files: false })
    .catch(throwDropboxFailure)

  return (await listPagesFrom(firstPage)).filter(isFileOrFolder)
}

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
      return listDropboxFolder(dropbox, item.id)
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
        items: await listDropboxFolder(dropbox, DROPBOX_ROOT_PATH),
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
