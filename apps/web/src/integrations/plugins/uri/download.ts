import { resolveDownloadFileName } from "@oboku/shared"
import { downloadThroughServerProxy } from "../../../download/downloadThroughServerProxy"
import type { HttpApiClientWeb } from "../../../http"
import type { Download } from "../../../http/useDownload"

const toWebAddressFileName = ({
  url,
  contentDisposition,
}: {
  url: string
  contentDisposition?: string
}) => resolveDownloadFileName({ contentDisposition, url }) ?? url

export const downloadFromWebAddress = async ({
  url,
  download,
  onDownloadProgress,
  signal,
}: {
  url: string
  download: Download
  onDownloadProgress: (progress: number) => void
  signal: AbortSignal
}) => {
  const response = await download({
    responseType: "blob",
    signal,
    url,
    onDownloadProgress: function reportDownloadProgress(event) {
      onDownloadProgress(event.loaded / (event.total ?? 1))
    },
  })

  return {
    data: response.data,
    fileName: toWebAddressFileName({
      url,
      contentDisposition: response.headers["content-disposition"],
    }),
  }
}

export const downloadWebAddressThroughServer = async ({
  url,
  httpClientApi,
  linkId,
  onDownloadProgress,
  signal,
}: {
  url: string
  httpClientApi: HttpApiClientWeb
  linkId: string
  onDownloadProgress: (progress: number) => void
  signal: AbortSignal
}) => {
  const { data, headers } = await downloadThroughServerProxy({
    httpClientApi,
    linkId,
    onDownloadProgress,
    signal,
  })

  return {
    data,
    fileName: toWebAddressFileName({
      url,
      contentDisposition: headers.get("Content-Disposition") ?? undefined,
    }),
  }
}
