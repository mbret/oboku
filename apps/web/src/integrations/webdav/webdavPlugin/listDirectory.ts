import {
  WEBDAV_ROOT_PATH,
  webdavListDirectory,
  type WebdavDirectoryItemDto,
} from "@oboku/shared"
import type { FileStat, WebDAVClient } from "webdav"
import type { ConnectionParams } from "../../../connectors/TestConnection"
import type { HttpApiClientWeb } from "../../../http"
import { createWebdavClient } from "./auth/connect"

const toWebdavDirectoryItem = (item: FileStat): WebdavDirectoryItemDto => ({
  filename: item.filename,
  basename: item.basename,
  type: item.type,
  mime: item.mime,
  etag: item.etag ?? undefined,
})

const listDirectoryThroughServerProxy = async ({
  httpClientApi,
  connection: { url, username, password, allowSelfSigned },
  path,
}: {
  httpClientApi: HttpApiClientWeb
  connection: ConnectionParams
  path: string
}) => {
  const { data } = await webdavListDirectory({
    client: httpClientApi.sdkClient,
    body: {
      url,
      username,
      providerCredentials: { password },
      allowSelfSigned,
      path,
    },
  })

  return data.items
}

const listDirectoryFromWebdavServer = async ({
  client,
  path,
}: {
  client: WebDAVClient
  path: string
}) => {
  const items = await client.getDirectoryContents(path)

  return items.map(toWebdavDirectoryItem)
}

/** The browser lists every folder with one client, which remembers how the server signs in. */
export const createWebdavDirectoryLister = ({
  connection,
  httpClientApi,
}: {
  connection: ConnectionParams
  httpClientApi: HttpApiClientWeb
}) => {
  if (connection.proxyThroughServer) {
    return function listDirectoryThroughServer(path: string) {
      return listDirectoryThroughServerProxy({
        httpClientApi,
        connection,
        path,
      })
    }
  }

  const client = createWebdavClient({
    url: connection.url,
    username: connection.username,
    password: connection.password,
  })

  return function listDirectoryFromServer(path: string) {
    return listDirectoryFromWebdavServer({ client, path })
  }
}

const toParentPath = (path: string) =>
  path.slice(0, path.lastIndexOf("/")) || WEBDAV_ROOT_PATH

/**
 * Finds an item by its path in the listing of its folder, and lists each
 * folder once. A listing that fails is listed again on the next call.
 */
export const createWebdavItemFinder = (
  listDirectory: (path: string) => Promise<WebdavDirectoryItemDto[]>,
) => {
  const listings = new Map<string, Promise<WebdavDirectoryItemDto[]>>()

  const listFolderOnce = (path: string) => {
    const listing =
      listings.get(path) ??
      listDirectory(path).catch(function forgetFailedListing(error) {
        listings.delete(path)

        throw error
      })

    listings.set(path, listing)

    return listing
  }

  return async function findItem(path: string) {
    const siblings = await listFolderOnce(toParentPath(path))

    return siblings.find((sibling) => sibling.filename === path)
  }
}
