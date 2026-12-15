import {
  synologyDriveGetFile,
  synologyDriveListFiles,
  synologyDriveSignIn,
  type SynologyDriveBrowseItemDto,
} from "@oboku/shared"
import {
  browseSynologyDriveItems as browseSynologyDriveItemsShared,
  buildSynologyDriveGetItemParams as buildSynologyDriveGetItemParamsShared,
  buildSynologyDriveLoginParams,
  getSynologyDriveDownloadUrls as getSynologyDriveDownloadUrlsShared,
  isSynologyDriveBrowseNodeId,
  mapSynologyDriveItemToBrowseItem,
  parseSynologyDriveGetItemPayload,
  parseSynologyDriveListPagePayload,
  type SynologyDriveBrowseItem,
  type SynologyDriveBrowseNodeId,
} from "@oboku/synology"
import type { ConnectionParams } from "../../../connectors/TestConnection"
import type { HttpApiClientWeb } from "../../../http"
import {
  requestSynologyJson,
  signInSynology,
  type SynologyConnectorSession,
  throwAsDirectReadFailure,
  toServerSession,
} from "../../synology/client"

const toSynologyDriveBrowseItem = (
  item: SynologyDriveBrowseItemDto,
): SynologyDriveBrowseItem => {
  const { id } = item

  if (!isSynologyDriveBrowseNodeId(id)) {
    throw new Error(`Synology Drive item ${id} has an unknown id`)
  }

  return { ...item, id }
}

export const getSynologyDriveBrowseItem = async ({
  fileId,
  httpClientApi,
  session,
}: {
  fileId: string
  httpClientApi: HttpApiClientWeb
  session: SynologyConnectorSession
}) => {
  if (session.proxyThroughServer) {
    const { data } = await synologyDriveGetFile({
      client: httpClientApi.sdkClient,
      body: { ...toServerSession(session), fileId },
    }).catch(throwAsDirectReadFailure)

    return toSynologyDriveBrowseItem(data)
  }

  return requestSynologyJson({
    baseUrl: session.auth.baseUrl,
    params: buildSynologyDriveGetItemParamsShared({ fileId, session }),
    parse: (payload) =>
      mapSynologyDriveItemToBrowseItem(
        parseSynologyDriveGetItemPayload(payload),
      ),
  })
}

export const getSynologyDriveDownloadUrls = ({
  fileId,
  session,
}: {
  fileId: string
  session: SynologyConnectorSession
}) => getSynologyDriveDownloadUrlsShared({ fileId, session })

/**
 * Signs in to the NAS of `connection`: from oboku's server when the
 * connection uses it as a proxy, else from the browser.
 */
export const signInSynologyDrive = async ({
  connection,
  httpClientApi,
}: {
  connection: ConnectionParams
  httpClientApi: HttpApiClientWeb
}) =>
  signInSynology({
    connection,
    loginParams: buildSynologyDriveLoginParams({
      baseUrl: connection.url,
      password: connection.password,
      username: connection.username,
    }),
    signInThroughServer: async function signInFromServer(body) {
      const { data } = await synologyDriveSignIn({
        client: httpClientApi.sdkClient,
        body,
      })

      return data
    },
  })

export const browseSynologyDrive = async ({
  httpClientApi,
  nodeId,
  session,
}: {
  httpClientApi: HttpApiClientWeb
  nodeId?: SynologyDriveBrowseNodeId
  session: SynologyConnectorSession
}) => {
  if (session.proxyThroughServer) {
    const { data } = await synologyDriveListFiles({
      client: httpClientApi.sdkClient,
      body: { ...toServerSession(session), nodeId },
    }).catch(throwAsDirectReadFailure)

    return { items: data.items.map(toSynologyDriveBrowseItem) }
  }

  return {
    items: await browseSynologyDriveItemsShared({
      nodeId,
      requestPage: (params: URLSearchParams) =>
        requestSynologyJson({
          baseUrl: session.auth.baseUrl,
          params,
          parse: parseSynologyDriveListPagePayload,
        }),
      session,
    }),
  }
}
