import { isFileSupported } from "@oboku/shared"
import { Logger } from "@nestjs/common"
import {
  buildApiUrls,
  buildSynologyDriveGetItemParams,
  buildSynologyDriveLoginParams,
  getSynologyDriveDownloadUrls,
  getSynologyDriveItemFileId,
  getSynologyDriveItemName,
  getSynologyDriveItemType,
  isSynologyDriveDownloadErrorContentType,
  listAllSynologyDriveFolderItems,
  mapSynologyDriveItemToMetadata,
  parseSynologyDriveDownloadErrorPayload,
  parseSynologyDriveGetItemPayload,
  parseSynologyDriveListPagePayload,
  parseSynologyDriveLoginPayload,
  type SynologyDriveApiCredentials,
  type SynologyDriveItem,
  type SynologyDriveSession,
  type SynologyDriveSessionAuth,
} from "@oboku/synology"
import axios, { type AxiosError, AxiosResponse } from "axios"
import type { Readable } from "node:stream"
import { text as readText } from "node:stream/consumers"
import type { SynchronizeAbleItem } from "../types.js"
import { UnusableAnswerError } from "../../http/answeredStatus.js"
import { getUserAddressRequestOptions } from "../../http/userAddressAgents.js"
import { toRequestFailure } from "../../http/requestFailure.js"
import { createAnsweredStatusError } from "../../http/userAddressRequest.js"

type SynologyDriveRequestSession = SynologyDriveSession & {
  allowSelfSigned?: boolean
}

const logger = new Logger("SynologyDriveClient")
const SYNOLOGY_DRIVE_SYNC_CONCURRENCY = 2

const isAxiosNetworkError = (error: unknown): error is AxiosError =>
  axios.isAxiosError(error) && !error.response

const mapWithConcurrency = async <TInput, TOutput>(
  items: readonly TInput[],
  mapper: (item: TInput) => Promise<TOutput>,
  concurrency: number,
) => {
  const results: TOutput[] = []
  let index = 0

  const worker = async () => {
    while (index < items.length) {
      const currentIndex = index
      index += 1
      results[currentIndex] = await mapper(items[currentIndex] as TInput)
    }
  }

  const workerCount = Math.min(concurrency, items.length)

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      await worker()
    }),
  )

  return results
}

const countSynchronizeAbleItems = (
  items: SynchronizeAbleItem<"synology-drive">[],
): { files: number; folders: number } =>
  items.reduce(
    (acc, item) => {
      if (item.type === "file") {
        return {
          files: acc.files + 1,
          folders: acc.folders,
        }
      }

      const childCounts = countSynchronizeAbleItems(item.items ?? [])

      return {
        files: acc.files + childCounts.files,
        folders: acc.folders + 1 + childCounts.folders,
      }
    },
    { files: 0, folders: 0 },
  )

const isSupportedSynologyDriveItem = (item: SynologyDriveItem) => {
  const metadata = mapSynologyDriveItemToMetadata(item)

  return isFileSupported({
    mimeType: metadata.contentType,
    name: metadata.name,
  })
}

/** What `parse` reads from a Synology Drive answer. `parse` throws for an API error and for a payload it does not know. */
const readAnswer = <TPayload, TAnswer>(
  parse: (payload: TPayload) => TAnswer,
  payload: TPayload,
) => {
  try {
    return parse(payload)
  } catch (parseFailure) {
    throw new UnusableAnswerError(
      "Synology Drive answered with an error or with a payload it does not know",
      { cause: parseFailure },
    )
  }
}

const requestJson = async <T>({
  allowSelfSigned,
  baseUrl,
  endpoint = "entry.cgi",
  params,
  parse,
}: {
  allowSelfSigned?: boolean
  baseUrl: string
  endpoint?: "auth.cgi" | "entry.cgi"
  params: URLSearchParams
  parse: (payload: unknown) => T
}) => {
  const urls = buildApiUrls(baseUrl, endpoint)
  let lastStatus: number | undefined
  let lastError: Error | undefined

  for (const url of urls) {
    url.search = params.toString()

    let response: AxiosResponse<unknown>

    try {
      response = await axios.get(url.toString(), {
        headers: {
          Accept: "application/json",
        },
        ...getUserAddressRequestOptions({ allowSelfSigned }),
        validateStatus: () => true,
      })
    } catch (error) {
      if (!axios.isAxiosError(error)) {
        throw error
      }

      const requestFailure = toRequestFailure(
        `Synology Drive request failed for ${url.origin}`,
        error,
      )

      if (isAxiosNetworkError(error)) {
        lastError = requestFailure
        continue
      }

      throw requestFailure
    }

    lastStatus = response.status

    if (response.status >= 200 && response.status < 300) {
      return readAnswer(parse, response.data)
    }

    if (response.status !== 404) {
      throw createAnsweredStatusError("Synology Drive request", response.status)
    }
  }

  if (lastError) {
    throw lastError
  }

  throw new UnusableAnswerError(
    `Synology Drive request failed with status ${lastStatus ?? "unknown"}`,
  )
}

const toSessionAuth = (
  credentials: SynologyDriveApiCredentials,
  connector: { url: string; username: string },
): SynologyDriveSessionAuth => ({
  ...credentials,
  baseUrl: connector.url,
  username: connector.username,
})

export const signInSynologyDrive = async (
  auth: SynologyDriveSessionAuth,
  options?: { allowSelfSigned?: boolean },
): Promise<SynologyDriveRequestSession> => {
  const { sid } = await requestJson({
    allowSelfSigned: options?.allowSelfSigned,
    baseUrl: auth.baseUrl,
    endpoint: "auth.cgi",
    params: buildSynologyDriveLoginParams(auth),
    parse: parseSynologyDriveLoginPayload,
  })

  return {
    allowSelfSigned: options?.allowSelfSigned,
    auth,
    sid,
  }
}

export const getSynologyDriveSession = async ({
  connector,
  providerCredentials,
}: {
  connector: { allowSelfSigned?: boolean; url: string; username: string }
  providerCredentials: SynologyDriveApiCredentials
}) =>
  signInSynologyDrive(toSessionAuth(providerCredentials, connector), {
    allowSelfSigned: connector.allowSelfSigned,
  })

const listFolderItems = async ({
  path,
  session,
}: {
  path: string
  session: SynologyDriveRequestSession
}) =>
  listAllSynologyDriveFolderItems({
    path,
    requestPage: (params) =>
      requestJson({
        allowSelfSigned: session.allowSelfSigned,
        baseUrl: session.auth.baseUrl,
        params,
        parse: parseSynologyDriveListPagePayload,
      }),
    session,
  })

const getSynologyDriveItem = async ({
  fileId,
  session,
}: {
  fileId: string
  session: SynologyDriveRequestSession
}) =>
  requestJson({
    allowSelfSigned: session.allowSelfSigned,
    baseUrl: session.auth.baseUrl,
    params: buildSynologyDriveGetItemParams({
      fileId,
      session,
    }),
    parse: parseSynologyDriveGetItemPayload,
  })

export const getSynologyDriveItemMetadata = async ({
  fileId,
  session,
}: {
  fileId: string
  session: SynologyDriveRequestSession
}) =>
  mapSynologyDriveItemToMetadata(
    await getSynologyDriveItem({
      fileId,
      session,
    }),
  )

const parseDownloadErrorCode = (payloadText: string) => {
  const payload = parseSynologyDriveDownloadErrorPayload(
    JSON.parse(payloadText),
  )

  return payload.success === false ? payload.error?.code : undefined
}

export const downloadSynologyDriveStream = async ({
  fileId,
  session,
}: {
  fileId: string
  session: SynologyDriveRequestSession
}) => {
  const urls = getSynologyDriveDownloadUrls({
    fileId,
    session,
  })

  let lastStatus: number | undefined
  let lastError: Error | undefined

  for (const url of urls) {
    let response: AxiosResponse<Readable>

    try {
      response = await axios.get<Readable>(url.toString(), {
        headers: {
          Accept: "application/octet-stream",
        },
        ...getUserAddressRequestOptions({
          allowSelfSigned: session.allowSelfSigned,
        }),
        responseType: "stream",
        validateStatus: () => true,
      })
    } catch (error) {
      if (!axios.isAxiosError(error)) {
        throw error
      }

      const downloadFailure = toRequestFailure(
        `Synology Drive download failed for ${new URL(url).origin}`,
        error,
      )

      if (isAxiosNetworkError(error)) {
        lastError = downloadFailure
        continue
      }

      throw downloadFailure
    }

    lastStatus = response.status

    if (response.status < 200 || response.status >= 300) {
      if (response.status === 404) {
        continue
      }

      throw createAnsweredStatusError(
        "Synology Drive download",
        response.status,
      )
    }

    const contentTypeHeader = response.headers["content-type"]
    const rawContentType = Array.isArray(contentTypeHeader)
      ? contentTypeHeader[0]
      : contentTypeHeader
    const contentType =
      typeof rawContentType === "string" ? rawContentType : undefined

    if (isSynologyDriveDownloadErrorContentType(contentType)) {
      const downloadErrorCode = readAnswer(
        parseDownloadErrorCode,
        await readText(response.data),
      )

      throw new UnusableAnswerError(
        downloadErrorCode
          ? `synology_drive_download_failed:${downloadErrorCode}`
          : "synology_drive_download_failed",
      )
    }

    return {
      stream: response.data,
    }
  }

  if (lastError) {
    throw lastError
  }

  throw new UnusableAnswerError(
    `Synology Drive download failed with status ${lastStatus ?? "unknown"}`,
  )
}

const toSynchronizeAbleItem = async ({
  connectorId,
  item,
  session,
}: {
  connectorId: string
  item: SynologyDriveItem
  session: SynologyDriveRequestSession
}): Promise<SynchronizeAbleItem<"synology-drive"> | null> => {
  const fileId = getSynologyDriveItemFileId(item)

  if (!fileId) {
    return null
  }

  const metadata = mapSynologyDriveItemToMetadata(item)
  const modifiedAt = metadata.modifiedAt ?? new Date().toISOString()

  if (getSynologyDriveItemType(item) === "file") {
    if (!isSupportedSynologyDriveItem(item)) {
      return null
    }

    return {
      linkData: {
        connectorId,
        fileId,
      },
      modifiedAt,
      name: getSynologyDriveItemName(item),
      type: "file",
    }
  }

  const children = await listFolderItems({
    path: `id:${fileId}`,
    session,
  })
  const childItems = (
    await mapWithConcurrency(
      children,
      async (child) =>
        toSynchronizeAbleItem({
          connectorId,
          item: child,
          session,
        }),
      SYNOLOGY_DRIVE_SYNC_CONCURRENCY,
    )
  ).filter(
    (child): child is SynchronizeAbleItem<"synology-drive"> => child !== null,
  )

  if (childItems.length === 0) {
    return null
  }

  return {
    items: childItems,
    linkData: {
      connectorId,
      fileId,
    },
    modifiedAt,
    name: getSynologyDriveItemName(item),
    type: "folder",
  }
}

export const getSynchronizeAbleLibrarySyncFromItems = async ({
  connectorId,
  items,
  session,
}: {
  connectorId: string
  items: readonly string[]
  session: SynologyDriveRequestSession
}) => {
  const uniqueItems = Array.from(new Set(items))

  logger.log(
    `Starting Synology Drive browsing for ${uniqueItems.length} selected item(s)`,
  )

  const synchronizeAbleItems = (
    await mapWithConcurrency(
      uniqueItems,
      async (fileId) => {
        const item = await getSynologyDriveItem({
          fileId,
          session,
        })

        return await toSynchronizeAbleItem({
          connectorId,
          item,
          session,
        })
      },
      SYNOLOGY_DRIVE_SYNC_CONCURRENCY,
    )
  ).filter(
    (item): item is SynchronizeAbleItem<"synology-drive"> => item !== null,
  )

  const counts = countSynchronizeAbleItems(synchronizeAbleItems)

  logger.log(
    `Retrieved ${counts.files} file(s) and ${counts.folders} folder(s) from Synology Drive`,
  )

  return {
    items: synchronizeAbleItems,
  }
}
