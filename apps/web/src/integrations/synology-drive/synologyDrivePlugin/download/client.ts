import {
  isSynologyDriveDownloadErrorContentType,
  parseSynologyDriveDownloadErrorPayload,
} from "@oboku/synology"
import { readBlobReportingProgress } from "../../../../download/downloadThroughServerProxy"
import type { HttpApiClientWeb } from "../../../../http"
import { isXMLHttpResponseError } from "../../../../http/httpClient.web"
import type { Download } from "../../../../http/useDownload"
import {
  getSynologyDriveBrowseItem,
  getSynologyDriveDownloadUrls,
  getThroughServer,
  isNotFoundThroughServer,
  type SynologyDriveSession,
} from "../client"

const tryParseDownloadErrorPayload = (payload: unknown) => {
  try {
    return parseSynologyDriveDownloadErrorPayload(payload)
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

type DownloadFromUrlParams = {
  onDownloadProgress: (progress: number) => void
  signal: AbortSignal
  url: string
}

type BrowserDownloadParams = DownloadFromUrlParams & { download: Download }

type ServerDownloadParams = DownloadFromUrlParams & {
  httpClientApi: HttpApiClientWeb
  session: SynologyDriveSession
}

const downloadFromBrowser = async ({
  download,
  onDownloadProgress,
  signal,
  url,
}: BrowserDownloadParams) => {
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

  return {
    data: response.data,
    contentType: response.headers["content-type"] ?? response.data.type,
  }
}

const downloadThroughServer = async ({
  httpClientApi,
  onDownloadProgress,
  session,
  signal,
  url,
}: ServerDownloadParams) => {
  const response = await getThroughServer({
    allowSelfSigned: session.allowSelfSigned,
    httpClientApi,
    signal,
    url,
  })
  const data = await readBlobReportingProgress({ response, onDownloadProgress })

  return { data, contentType: data.type }
}

const downloadBlobFromUrl = async ({
  download,
  httpClientApi,
  session,
  ...params
}: BrowserDownloadParams & ServerDownloadParams) => {
  const { data, contentType } = session.proxyThroughServer
    ? await downloadThroughServer({ ...params, httpClientApi, session })
    : await downloadFromBrowser({ ...params, download })

  if (isSynologyDriveDownloadErrorContentType(contentType)) {
    await throwDownloadError(data)
  }

  return { data }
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
  const urls = getSynologyDriveDownloadUrls({
    fileId,
    session,
  })
  const fileName =
    (
      await getSynologyDriveBrowseItem({
        fileId,
        httpClientApi,
        session,
      })
    ).name.trim() || fileId

  let lastError: unknown

  for (const url of urls) {
    try {
      const result = await downloadBlobFromUrl({
        download,
        httpClientApi,
        onDownloadProgress,
        session,
        signal,
        url,
      })

      return {
        ...result,
        fileName,
      }
    } catch (error) {
      lastError = error

      const isNotFoundOnNas =
        (isXMLHttpResponseError(error) && error.status === 404) ||
        isNotFoundThroughServer(error)

      if (isNotFoundOnNas) {
        continue
      }

      throw error
    }
  }

  throw lastError ?? new Error("Synology Drive download failed.")
}
