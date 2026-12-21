import { t } from "@lingui/core/macro"
import {
  isSynologyDownloadErrorContentType,
  parseSynologyDownloadFailure,
  requestFirstAnsweringSynologyApiAddress,
} from "@oboku/synology"
import { isXMLHttpResponseError } from "../../../http/httpClient.web"
import type { Download } from "../../../http/useDownload"
import { isSessionRefusedStatus, SynologyAuthenticationError } from "./client"

const throwDownloadError = async (blob: Blob) => {
  const failure = parseSynologyDownloadFailure(JSON.parse(await blob.text()))

  if (failure) {
    const failureCode = failure.code

    throw new Error(
      failureCode
        ? t`The download from the Synology NAS failed (${failureCode}).`
        : t`The download from the Synology NAS failed.`,
    )
  }

  throw new Error(t`The Synology NAS returned JSON instead of file data.`)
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

  return response.data
}

/**
 * The file of the first of `urls` that answers other than 404, downloaded by
 * the browser. DSM answers a refused download with a JSON error instead of
 * the file. An answer of 401 or 403 throws `SynologyAuthenticationError`.
 */
export const downloadSynologyBlob = async ({
  download,
  onDownloadProgress,
  signal,
  urls,
}: {
  download: Download
  onDownloadProgress: (progress: number) => void
  signal: AbortSignal
  urls: readonly string[]
}) =>
  requestFirstAnsweringSynologyApiAddress<string, Blob>({
    urls,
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
        const status = isXMLHttpResponseError(error) ? error.status : undefined

        if (status === 404) return { type: "not-found" }

        throw isSessionRefusedStatus(status)
          ? new SynologyAuthenticationError(status)
          : error
      }
    },
    toNotFoundError: () =>
      new Error(t`The download from the Synology NAS failed.`),
  })
