import { getFileNameFromContentDisposition } from "@oboku/shared"
import {
  downloadThroughServerProxy,
  readBlobReportingProgress,
} from "../../../download/downloadThroughServerProxy"
import type { HttpApiClientWeb } from "../../../http"
import { createWebdavClient } from "./auth/connect"

const toWebdavFileName = ({
  filePath,
  contentDisposition,
}: {
  filePath: string
  contentDisposition?: string
}) =>
  getFileNameFromContentDisposition(contentDisposition) ??
  filePath.split("/").pop() ??
  filePath

export const downloadFromWebdavServer = async ({
  url,
  username,
  password,
  filePath,
  onDownloadProgress,
  signal,
}: {
  url: string
  username: string
  password: string
  filePath: string
  onDownloadProgress: (progress: number) => void
  signal: AbortSignal
}) => {
  const client = createWebdavClient({ url, username, password })
  const response = await client.customRequest(filePath, {
    method: "GET",
    signal,
  })

  if (!(response instanceof Response)) {
    throw new Error("Unknown response type")
  }

  const file = await readBlobReportingProgress({ response, onDownloadProgress })
  const fileWithoutMediaType = new Blob([file])

  return {
    data: fileWithoutMediaType,
    fileName: toWebdavFileName({ filePath }),
  }
}

export const downloadWebdavFileThroughServer = async ({
  filePath,
  httpClientApi,
  linkId,
  password,
  onDownloadProgress,
  signal,
}: {
  filePath: string
  httpClientApi: HttpApiClientWeb
  linkId: string
  password: string
  onDownloadProgress: (progress: number) => void
  signal: AbortSignal
}) => {
  const { data, headers } = await downloadThroughServerProxy({
    httpClientApi,
    linkId,
    password,
    onDownloadProgress,
    signal,
  })

  return {
    data,
    fileName: toWebdavFileName({
      filePath,
      contentDisposition: headers.get("Content-Disposition") ?? undefined,
    }),
  }
}
