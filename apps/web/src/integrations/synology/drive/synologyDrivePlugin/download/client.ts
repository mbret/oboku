import { synologyDriveDownloadFile } from "@oboku/shared"
import { getSynologyDriveDownloadUrls } from "@oboku/synology"
import { readBlobReportingProgress } from "../../../../../download/downloadThroughServerProxy"
import type { HttpApiClientWeb } from "../../../../../http"
import type { Download } from "../../../../../http/useDownload"
import {
  type SynologyConnectorSession,
  throwAsDirectReadFailure,
  toServerSession,
} from "../../../common/client"
import { downloadSynologyBlob } from "../../../common/download"
import { getSynologyDriveBrowseItem } from "../client"

export const downloadSynologyDriveBlob = async ({
  download,
  fileId,
  httpClientApi,
  onDownloadProgress,
  session,
  signal,
}: {
  download: Download
  fileId: string
  httpClientApi: HttpApiClientWeb
  onDownloadProgress: (progress: number) => void
  session: SynologyConnectorSession
  signal: AbortSignal
}) => {
  const fileName =
    (
      await getSynologyDriveBrowseItem({
        fileId,
        httpClientApi,
        session,
      })
    ).name.trim() || fileId

  if (session.proxyThroughServer) {
    const { response } = await synologyDriveDownloadFile({
      client: httpClientApi.sdkClient,
      body: { ...toServerSession(session), fileId },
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
      urls: getSynologyDriveDownloadUrls({ fileId, session }),
    }),
    fileName,
  }
}
