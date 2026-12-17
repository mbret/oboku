import { isFileSupported, WEBDAV_ROOT_PATH } from "@oboku/shared"
import type { FileStat, WebDAVClient } from "webdav"
import {
  listPickedSynchronizeAbleItems,
  listSynchronizeAbleTree,
  type SyncEntry,
} from "../plugins/listSynchronizeAbleTree.js"
import {
  normalizeLastmod,
  throwWebdavFailure,
  toStatedFileFacts,
} from "./operations.js"

/** The most requests that a library sync sends to a WebDAV server at the same time. */
const WEBDAV_SYNC_CONCURRENCY = 4

const listFolder = (client: WebDAVClient, path: string) =>
  client.getDirectoryContents(path).catch(throwWebdavFailure)

/**
 * The item at `path`. webdav names it by `path`, not by the server's answer
 * (webdav 5.12 `getStat`), so a picked folder keeps the path of its pick.
 */
const readItem = async (client: WebDAVClient, path: string) => {
  const response = await client.stat(path).catch(throwWebdavFailure)

  return "data" in response ? response.data : response
}

const toSyncEntry = ({
  client,
  connectorId,
  item,
}: {
  client: WebDAVClient
  connectorId: string
  item: FileStat
}): SyncEntry<"webdav", FileStat> => {
  const fields = {
    name: item.basename,
    modifiedAt: normalizeLastmod(item.lastmod),
  }

  if (item.type === "file") {
    return isFileSupported({ mimeType: item.mime, name: item.basename })
      ? {
          ...fields,
          type: "file",
          linkData: {
            connectorId,
            filePath: item.filename,
            ...toStatedFileFacts(item),
          },
        }
      : undefined
  }

  return {
    ...fields,
    type: "folder",
    linkData: { connectorId, filePath: item.filename },
    listChildren: function listFolderChildren() {
      return listFolder(client, item.filename)
    },
  }
}

/**
 * The supported files of Everything, or of the picks at `paths`, and under
 * them, in their folders. A folder that holds no supported file is left out.
 * Everything covers the items at the connector's URL, and ignores `paths`.
 *
 * @throws the `RemoteRequestError` of the first path that the server cannot
 * read, such as a pick that no longer exists.
 */
export const listSynchronizeAbleItems = async ({
  client,
  connectorId,
  everything,
  paths,
}: {
  client: WebDAVClient
  connectorId: string
  everything: boolean
  paths: ReadonlyArray<string>
}) => {
  function toWebdavSyncEntry(item: FileStat) {
    return toSyncEntry({ client, connectorId, item })
  }

  if (everything) {
    return listSynchronizeAbleTree({
      items: await listFolder(client, WEBDAV_ROOT_PATH),
      concurrency: WEBDAV_SYNC_CONCURRENCY,
      toSyncEntry: toWebdavSyncEntry,
    })
  }

  return listPickedSynchronizeAbleItems({
    picks: paths,
    concurrency: WEBDAV_SYNC_CONCURRENCY,
    readPick: function readPickedItem(path) {
      return readItem(client, path)
    },
    toPickPath: function toItemPath(item) {
      return item.filename
    },
    toSyncEntry: toWebdavSyncEntry,
  })
}
