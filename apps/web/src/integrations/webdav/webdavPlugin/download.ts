import { getFileNameFromContentDisposition } from "@oboku/shared"
import { downloadThroughServerProxy } from "../../../download/downloadThroughServerProxy"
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
  signal,
}: {
  url: string
  username: string
  password: string
  filePath: string
  signal: AbortSignal
}) => {
  const client = createWebdavClient({ url, username, password })
  const content = await client.getFileContents(filePath, {
    format: "binary",
    signal,
  })

  if (!(content instanceof ArrayBuffer)) {
    throw new Error("Unknown data type")
  }

  return { data: new Blob([content]), fileName: toWebdavFileName({ filePath }) }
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
