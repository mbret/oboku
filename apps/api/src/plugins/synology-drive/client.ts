import { isFileSupported } from "@oboku/shared"
import { Logger } from "@nestjs/common"
import {
  buildApiUrls,
  buildSynologyDriveGetItemParams,
  browseSynologyDriveItems,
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
  SynologyDriveApiError,
  type SynologyDriveApiCredentials,
  type SynologyDriveBrowseNodeId,
  type SynologyDriveItem,
  type SynologyDriveSessionAuth,
  type SynologyDriveSession,
} from "@oboku/synology"
import axios, { type AxiosError, AxiosResponse } from "axios"
import type { Readable } from "node:stream"
import { text as readText } from "node:stream/consumers"
import type { SynchronizeAbleItem } from "../types.js"
import {
  createStatusFailure,
  isSuccessStatus,
  readAnswer,
  RemoteRequestError,
} from "../../http/remoteRequestError.js"
import { getUserAddressRequestOptions } from "../../http/userAddressAgents.js"
import {
  RESPONSE_TIMEOUT_MS,
  UNCOMPRESSED_ANSWER_HEADERS,
  withRequestFailures,
} from "../../http/userAddressRequest.js"
import { toAxiosRequestFailure } from "../../http/requestFailure.js"

export type SynologyDriveRequestSession = SynologyDriveSession & {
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

const UNUSABLE_ANSWER =
  "Synology Drive answered with an error or with a payload it does not know"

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
        timeout: RESPONSE_TIMEOUT_MS,
        validateStatus: () => true,
      })
    } catch (error) {
      if (!axios.isAxiosError(error)) {
        throw error
      }

      const requestFailure = toAxiosRequestFailure(
        `Synology Drive request failed for ${url.origin}`,
        error,
      )

      if (isAxiosNetworkError(error)) {
        lastError = requestFailure
        continue
      }

      throw requestFailure
    }

    if (isSuccessStatus(response.status)) {
      return readAnswer(UNUSABLE_ANSWER, parse, response.data)
    }

    if (response.status !== 404) {
      throw createStatusFailure(
        `Synology Drive request failed with status ${response.status}`,
        response.status,
      )
    }
  }

  if (lastError) {
    throw lastError
  }

  throw new RemoteRequestError(
    "unreadable-answer",
    "Synology Drive answered 404 at every API address",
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

/**
 * The sign-in error codes of DSM's `SYNO.API.Auth`, from the DSM Login Web API
 * guide: no such account or a wrong password (400), a disabled account (401),
 * a denied permission (402), a 2-step verification code that is missing or
 * wrong (403, 404), a 2-step verification that the account must set up (406),
 * a blocked IP address (407), and an expired password, or one that must change
 * (408, 409, 410).
 */
const SIGN_IN_REFUSED_API_ERROR_CODES = [
  400, 401, 402, 403, 404, 406, 407, 408, 409, 410,
]

const isSignInRefusedAnswer = (error: unknown) =>
  error instanceof RemoteRequestError &&
  error.kind === "unreadable-answer" &&
  error.cause instanceof SynologyDriveApiError &&
  error.cause.apiErrorCode !== undefined &&
  SIGN_IN_REFUSED_API_ERROR_CODES.includes(error.cause.apiErrorCode)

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
  }).catch(function throwSignInRefusal(error: unknown): never {
    throw isSignInRefusedAnswer(error)
      ? new RemoteRequestError(
          "refused",
          "Synology Drive refused the sign-in",
          {
            cause: error,
          },
        )
      : error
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

const createListPageRequest = (session: SynologyDriveRequestSession) =>
  function requestListPage(params: URLSearchParams) {
    return requestJson({
      allowSelfSigned: session.allowSelfSigned,
      baseUrl: session.auth.baseUrl,
      params,
      parse: parseSynologyDriveListPagePayload,
    })
  }

const listFolderItems = async ({
  path,
  session,
}: {
  path: string
  session: SynologyDriveRequestSession
}) =>
  listAllSynologyDriveFolderItems({
    path,
    requestPage: createListPageRequest(session),
    session,
  })

export const browseSynologyDrive = ({
  nodeId,
  session,
}: {
  nodeId?: SynologyDriveBrowseNodeId
  session: SynologyDriveRequestSession
}) =>
  browseSynologyDriveItems({
    nodeId,
    requestPage: createListPageRequest(session),
    session,
  })

export const getSynologyDriveItem = async ({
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

  let lastError: Error | undefined

  for (const url of urls) {
    let response: AxiosResponse<Readable>

    try {
      response = await axios.get<Readable>(url.toString(), {
        headers: {
          Accept: "application/octet-stream",
          ...UNCOMPRESSED_ANSWER_HEADERS,
        },
        ...getUserAddressRequestOptions({
          allowSelfSigned: session.allowSelfSigned,
        }),
        responseType: "stream",
        timeout: RESPONSE_TIMEOUT_MS,
        validateStatus: () => true,
      })
    } catch (error) {
      if (!axios.isAxiosError(error)) {
        throw error
      }

      const downloadFailure = toAxiosRequestFailure(
        `Synology Drive download failed for ${new URL(url).origin}`,
        error,
      )

      if (isAxiosNetworkError(error)) {
        lastError = downloadFailure
        continue
      }

      throw downloadFailure
    }

    if (!isSuccessStatus(response.status)) {
      if (response.status === 404) {
        continue
      }

      throw createStatusFailure(
        `Synology Drive download failed with status ${response.status}`,
        response.status,
      )
    }

    const contentTypeHeader = response.headers["content-type"]
    const rawContentType = Array.isArray(contentTypeHeader)
      ? contentTypeHeader[0]
      : contentTypeHeader
    const contentType =
      typeof rawContentType === "string" ? rawContentType : undefined

    const stream = withRequestFailures(
      "Synology Drive download failed",
      response.data,
    )

    if (isSynologyDriveDownloadErrorContentType(contentType)) {
      const downloadErrorPayload = await readText(stream)
      const downloadErrorCode = readAnswer(
        UNUSABLE_ANSWER,
        parseDownloadErrorCode,
        downloadErrorPayload,
      )

      throw new RemoteRequestError(
        "unreadable-answer",
        downloadErrorCode
          ? `synology_drive_download_failed:${downloadErrorCode}`
          : "synology_drive_download_failed",
      )
    }

    return { stream, headers: response.headers }
  }

  if (lastError) {
    throw lastError
  }

  throw new RemoteRequestError(
    "unreadable-answer",
    "Synology Drive answered 404 at every download address",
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
