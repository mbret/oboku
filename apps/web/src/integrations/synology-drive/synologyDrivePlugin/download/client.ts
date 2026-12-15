import { synologyDriveDownloadFile } from "@oboku/shared"
import {
  isSynologyDownloadErrorContentType,
  parseSynologyDownloadErrorPayload,
  requestFirstAnsweringSynologyApiAddress,
} from "@oboku/synology"
import { readBlobReportingProgress } from "../../../../download/downloadThroughServerProxy"
import type { HttpApiClientWeb } from "../../../../http"
import { isXMLHttpResponseError } from "../../../../http/httpClient.web"
import type { Download } from "../../../../http/useDownload"
import {
  getSynologyDriveBrowseItem,
  getSynologyDriveDownloadUrls,
  type SynologyDriveSession,
  toServerSession,
} from "../client"

const tryParseDownloadErrorPayload = (payload: unknown) => {
  try {
    return parseSynologyDownloadErrorPayload(payload)
  } catch {
    return undefined
  }
}

const throwDownloadError = async (blob: Blob) => {
  const payload = tryParseDownloadErrorPayload(JSON.parse(await blob.text()))

  if (payload?.success === false) {
    throw new Error(
      `Synology Drive download failed${payload.error?.code ? ` (${payload.error.code})` : ""}.`,
    )
  }

  throw new Error("Synology Drive returned JSON instead of file data.")
}

const downloadBlobFromUrl = async ({
  download,
  onDownloadProgress,
  signal,
  url,
}: {
  download: Download
  onDownloadProgress: (progress: number) => void
  signal: AbortSignal
  url: string
}) => {
  const response = await download({
    headers: {
      Accept: "application/octet-stream",
    },
    onDownloadProgress: (event) => {
      onDownloadProgress(
        event.lengthComputable && event.total > 0
          ? event.loaded / event.total
          : 0,
      )
    },
    responseType: "blob",
    signal,
    url,
  })

  const contentType = response.headers["content-type"] ?? response.data.type

  if (isSynologyDownloadErrorContentType(contentType)) {
    await throwDownloadError(response.data)
  }

  return {
    data: response.data,
  }
}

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
  session: SynologyDriveSession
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
    })

    return {
      data: await readBlobReportingProgress({ response, onDownloadProgress }),
      fileName,
    }
  }

  const { data } = await requestFirstAnsweringSynologyApiAddress<
    string,
    Awaited<ReturnType<typeof downloadBlobFromUrl>>
  >({
    urls: getSynologyDriveDownloadUrls({ fileId, session }),
    request: async function downloadFromAddress(url) {
      try {
        return {
          type: "answered",
          value: await downloadBlobFromUrl({
            download,
            onDownloadProgress,
            signal,
            url,
          }),
        }
      } catch (error) {
        const isNotFound = isXMLHttpResponseError(error) && error.status === 404

        if (!isNotFound) throw error

        return { type: "not-found" }
      }
    },
    toNotFoundError: () => new Error("Synology Drive download failed."),
  })

  return { data, fileName }
}
