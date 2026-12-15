import {
  synologyFileStationDownloadFile,
  synologyFileStationSignIn,
} from "@oboku/shared"
import {
  buildSynologyFileStationLoginParams,
  getSynologyFileStationDownloadUrls,
} from "@oboku/synology"
import type { ConnectionParams } from "../../../connectors/TestConnection"
import { readBlobReportingProgress } from "../../../download/downloadThroughServerProxy"
import type { HttpApiClientWeb } from "../../../http"
import type { Download } from "../../../http/useDownload"
import {
  signInSynology,
  type SynologyConnectorSession,
  toServerSession,
} from "../../synology/client"
import { downloadSynologyBlob } from "../../synology/download"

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
    })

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
