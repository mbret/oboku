import {
  synologyFileStationDownloadFile,
  synologyFileStationGetFile,
  synologyFileStationListFiles,
  synologyFileStationSignIn,
} from "@oboku/shared"
import {
  browseSynologyFileStationItems,
  buildSynologyFileStationGetInfoParams,
  buildSynologyFileStationLoginParams,
  getSynologyFileStationDownloadUrls,
  mapSynologyFileStationItemToBrowseItem,
  parseSynologyFileStationGetInfoPayload,
  parseSynologyFileStationListPagePayload,
} from "@oboku/synology"
import type { ConnectionParams } from "../../../../connectors/TestConnection"
import { readBlobReportingProgress } from "../../../../download/downloadThroughServerProxy"
import type { HttpApiClientWeb } from "../../../../http"
import type { Download } from "../../../../http/useDownload"
import {
  requestSynologyJson,
  signInSynology,
  type SynologyConnectorSession,
  throwAsDirectReadFailure,
  toServerSession,
} from "../../common/client"
import { downloadSynologyBlob } from "../../common/download"

/**
 * Signs in to the NAS of `connection`: from oboku's server when the
 * connection uses it as a proxy, else from the browser.
 */
export const signInSynologyFileStation = async ({
  connection,
  httpClientApi,
}: {
  connection: ConnectionParams
  httpClientApi: HttpApiClientWeb
}) =>
  signInSynology({
    connection,
    loginParams: buildSynologyFileStationLoginParams({
      baseUrl: connection.url,
      password: connection.password,
      username: connection.username,
    }),
    signInThroughServer: async function signInFromServer(body) {
      const { data } = await synologyFileStationSignIn({
        client: httpClientApi.sdkClient,
        body,
      })

      return data
    },
  })

/** The items of the folder at `folderPath`, or the shared folders without it. */
export const browseSynologyFileStation = async ({
  folderPath,
  httpClientApi,
  session,
}: {
  folderPath?: string
  httpClientApi: HttpApiClientWeb
  session: SynologyConnectorSession
}) => {
  if (session.proxyThroughServer) {
    const { data } = await synologyFileStationListFiles({
      client: httpClientApi.sdkClient,
      body: { ...toServerSession(session), folderPath },
    }).catch(throwAsDirectReadFailure)

    return data.items
  }

  return browseSynologyFileStationItems({
    folderPath,
    requestPage: function requestListPage(params: URLSearchParams) {
      return requestSynologyJson({
        baseUrl: session.auth.baseUrl,
        params,
        parse: parseSynologyFileStationListPagePayload,
      })
    },
    session,
  })
}

export const getSynologyFileStationBrowseItem = async ({
  httpClientApi,
  path,
  session,
}: {
  httpClientApi: HttpApiClientWeb
  path: string
  session: SynologyConnectorSession
}) => {
  if (session.proxyThroughServer) {
    const { data } = await synologyFileStationGetFile({
      client: httpClientApi.sdkClient,
      body: { ...toServerSession(session), path },
    }).catch(throwAsDirectReadFailure)

    return data
  }

  return mapSynologyFileStationItemToBrowseItem(
    await requestSynologyJson({
      baseUrl: session.auth.baseUrl,
      params: buildSynologyFileStationGetInfoParams({ path, session }),
      parse: parseSynologyFileStationGetInfoPayload,
    }),
  )
}

export const downloadSynologyFileStationBlob = async ({
  download,
  filePath,
  httpClientApi,
  onDownloadProgress,
  session,
  signal,
}: {
  download: Download
  filePath: string
  httpClientApi: HttpApiClientWeb
  onDownloadProgress: (progress: number) => void
  session: SynologyConnectorSession
  signal: AbortSignal
}) => {
  const fileName = filePath.slice(filePath.lastIndexOf("/") + 1)

  if (session.proxyThroughServer) {
    const { response } = await synologyFileStationDownloadFile({
      client: httpClientApi.sdkClient,
      body: { ...toServerSession(session), path: filePath },
      parseAs: "stream",
      signal,
    }).catch(throwAsDirectReadFailure)

    return {
      data: await readBlobReportingProgress({ response, onDownloadProgress }),
      fileName,
    }
  }

  return {
    data: await downloadSynologyBlob({
      download,
      onDownloadProgress,
      signal,
      urls: getSynologyFileStationDownloadUrls({ path: filePath, session }),
    }),
    fileName,
  }
}
