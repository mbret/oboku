import { WEBDAV_ROOT_PATH, type WebdavDirectoryItemDto } from "@oboku/shared"
import { isProxiedThroughServer } from "../../../../connectors/connectorDetails"
import { useExtractConnectorData } from "../../../../connectors/useExtractConnectorData"
import { useHttpClientApi } from "../../../../http"
import type { WebdavBackedType } from "../constants"
import {
  createWebdavDirectoryLister,
  createWebdavItemFinder,
} from "../listDirectory"
import { resolveWebdavUrl } from "./connect"

export type WebdavSession = {
  connectorId: string
  findItem: (path: string) => Promise<WebdavDirectoryItemDto | undefined>
  /** The items at the WebDAV URL. */
  items: WebdavDirectoryItemDto[]
  listDirectory: (path: string) => Promise<WebdavDirectoryItemDto[]>
  url: string
}

/**
 * Signs in with a connector of `connectorType` and lists the items at its
 * WebDAV URL: `webdavUrl` when given, else the connector's URL.
 */
export const useConnectWebdav = (
  {
    connectorType,
    webdavUrl,
  }: { connectorType: WebdavBackedType; webdavUrl?: string },
  options?: Pick<
    NonNullable<Parameters<typeof useExtractConnectorData>[1]>,
    "meta"
  >,
) => {
  const { mutateAsync: extractConnectorData } = useExtractConnectorData(
    { type: connectorType },
    options,
  )
  const httpClientApi = useHttpClientApi()

  return async function connectWebdav(
    connectorId: string,
  ): Promise<WebdavSession> {
    const { data } = await extractConnectorData({ connectorId })
    const url = resolveWebdavUrl({ connectorUrl: data.url, webdavUrl })
    const listDirectory = createWebdavDirectoryLister({
      connection: {
        url,
        username: data.username,
        password: data.password,
        allowSelfSigned: data.allowSelfSigned,
        proxyThroughServer: isProxiedThroughServer(data),
      },
      httpClientApi,
    })

    return {
      connectorId,
      findItem: createWebdavItemFinder(listDirectory),
      items: await listDirectory(WEBDAV_ROOT_PATH),
      listDirectory,
      url,
    }
  }
}
