import { isFileSupported, toTopMostItems } from "@oboku/shared"
import { Logger } from "@nestjs/common"
import {
  browseSynologyDriveItems,
  buildApiUrls,
  buildSynologyDriveGetItemParams,
  buildSynologyDriveLoginParams,
  getSynologyDriveDownloadUrls,
  getSynologyDriveItemFileId,
  getSynologyDriveItemName,
  getSynologyDriveItemPath,
  getSynologyDriveItemType,
  isSynologyDownloadErrorContentType,
  isSynologySessionApiError,
  isSynologySignInRefusedApiError,
  listAllSynologyDriveFolderItems,
  mapSynologyDriveItemToBrowseItem,
  mapSynologyDriveItemToMetadata,
  parseSynologyDownloadErrorPayload,
  parseSynologyDriveGetItemPayload,
  parseSynologyDriveListPagePayload,
  parseSynologyLoginPayload,
  requestFirstAnsweringSynologyApiAddress,
  SynologyApiError,
  type SynologyApiCredentials,
  type SynologyApiEndpoint,
  type SynologyDriveBrowseNodeId,
  type SynologyDriveItem,
  type SynologySession,
  type SynologySessionAuth,
} from "@oboku/synology"
import axios, { type AxiosError, AxiosResponse } from "axios"
import { text as readText } from "node:stream/consumers"
import type { SynchronizeAbleItem } from "../plugins/types.js"
import {
  createStatusFailure,
  isSuccessStatus,
  readAnswer,
  RemoteRequestError,
} from "../../http/remoteRequestError.js"
import { getUserAddressRequestOptions } from "../../http/userAddressAgents.js"
import {
  requestUserAddress,
  toHeaderText,
  UNCOMPRESSED_ANSWER_HEADERS,
} from "../../http/userAddressRequest.js"
import { toAxiosRequestFailure } from "../../http/requestFailure.js"

export type SynologyDriveRequestSession = SynologySession & {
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
  signal,
}: {
  allowSelfSigned?: boolean
  baseUrl: string
  endpoint?: SynologyApiEndpoint
  params: URLSearchParams
  parse: (payload: unknown) => T
  signal?: AbortSignal
}) =>
  requestFirstAnsweringSynologyApiAddress<URL, T>({
    urls: buildApiUrls(baseUrl, endpoint),
    request: async function requestApiAddress(url) {
      url.search = params.toString()

      let response: AxiosResponse<unknown>

      try {
        response = await axios.get(url.toString(), {
          headers: {
            Accept: "application/json",
          },
          ...getUserAddressRequestOptions({ allowSelfSigned }),
          signal,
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
          return { type: "unreachable", error: requestFailure }
        }

        throw requestFailure
      }

      if (isSuccessStatus(response.status)) {
        return {
          type: "answered",
          value: readAnswer(UNUSABLE_ANSWER, parse, response.data),
        }
      }

      if (response.status === 404) return { type: "not-found" }

      throw createStatusFailure(
        `Synology Drive request failed with status ${response.status}`,
        response.status,
      )
    },
    toNotFoundError: () =>
      new RemoteRequestError(
        "unreadable-answer",
        "Synology Drive answered 404 at every API address",
      ),
  })

const toSessionAuth = (
  credentials: SynologyApiCredentials,
  connector: { url: string; username: string },
): SynologySessionAuth => ({
  ...credentials,
  baseUrl: connector.url,
  username: connector.username,
})

/** The error that DSM stated in the body of its answer, if it stated one. */
const toAnsweredApiError = (error: unknown) =>
  error instanceof RemoteRequestError &&
  error.kind === "unreadable-answer" &&
  error.cause instanceof SynologyApiError
    ? error.cause
    : undefined

const isSignInRefusedAnswer = (error: unknown) =>
  isSynologySignInRefusedApiError(toAnsweredApiError(error))

/**
 * The failure of a read of items that DSM answers with an error code. A
 * session code refuses the read, as a 401 does. Any other code means that
 * Synology Drive could not read the item, such as a deleted one.
 */
function throwItemReadFailure(error: unknown): never {
  const answeredApiError = toAnsweredApiError(error)

  if (!answeredApiError) throw error

  throw isSynologySessionApiError(answeredApiError)
    ? new RemoteRequestError("refused", "Synology Drive ended the session", {
        cause: error,
      })
    : new RemoteRequestError(
        "not-found",
        "Synology Drive could not read the item",
        {
          cause: error,
        },
      )
}

export const signInSynologyDrive = async (
  auth: SynologySessionAuth,
  options?: { allowSelfSigned?: boolean; signal?: AbortSignal },
): Promise<SynologyDriveRequestSession> => {
  const { sid } = await requestJson({
    allowSelfSigned: options?.allowSelfSigned,
    baseUrl: auth.baseUrl,
    endpoint: "auth.cgi",
    params: buildSynologyDriveLoginParams(auth),
    parse: parseSynologyLoginPayload,
    signal: options?.signal,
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
  providerCredentials: SynologyApiCredentials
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
      }).catch(throwItemReadFailure),
    session,
  })

const getSynologyDriveItem = async ({
  fileId,
  session,
  signal,
}: {
  fileId: string
  session: SynologyDriveRequestSession
  signal?: AbortSignal
}) =>
  requestJson({
    allowSelfSigned: session.allowSelfSigned,
    baseUrl: session.auth.baseUrl,
    params: buildSynologyDriveGetItemParams({
      fileId,
      session,
    }),
    parse: parseSynologyDriveGetItemPayload,
    signal,
  }).catch(throwItemReadFailure)

export const getSynologyDriveBrowseItem = async (params: {
  fileId: string
  session: SynologyDriveRequestSession
  signal?: AbortSignal
}) => mapSynologyDriveItemToBrowseItem(await getSynologyDriveItem(params))

/** The children of `nodeId`, or the roots without it. */
export const listSynologyDriveBrowseItems = async ({
  nodeId,
  session,
  signal,
}: {
  nodeId?: SynologyDriveBrowseNodeId
  session: SynologyDriveRequestSession
  signal?: AbortSignal
}) =>
  browseSynologyDriveItems({
    nodeId,
    requestPage: function requestListPage(params) {
      return requestJson({
        allowSelfSigned: session.allowSelfSigned,
        baseUrl: session.auth.baseUrl,
        params,
        parse: parseSynologyDriveListPagePayload,
        signal,
      }).catch(throwItemReadFailure)
    },
    session,
  })

export const getSynologyDriveItemMetadata = async (params: {
  fileId: string
  session: SynologyDriveRequestSession
  signal?: AbortSignal
}) => mapSynologyDriveItemToMetadata(await getSynologyDriveItem(params))

type DownloadedFile = Pick<
  Awaited<ReturnType<typeof requestUserAddress>>,
  "headers" | "stream"
>

const parseDownloadErrorCode = (payloadText: string) => {
  const payload = parseSynologyDownloadErrorPayload(JSON.parse(payloadText))

  return payload.success === false ? payload.error?.code : undefined
}

export const downloadSynologyDriveStream = async ({
  fileId,
  session,
}: {
  fileId: string
  session: SynologyDriveRequestSession
}) => {
  return requestFirstAnsweringSynologyApiAddress<string, DownloadedFile>({
    urls: getSynologyDriveDownloadUrls({ fileId, session }),
    request: async function downloadFromAddress(urlText) {
      const url = new URL(urlText)
      let answer: Awaited<ReturnType<typeof requestUserAddress>>

      try {
        answer = await requestUserAddress({
          url,
          request: `Synology Drive download from ${url.origin}`,
          headers: {
            Accept: "application/octet-stream",
            ...UNCOMPRESSED_ANSWER_HEADERS,
          },
          allowSelfSigned: session.allowSelfSigned,
        })
      } catch (error) {
        const isUnanswered =
          error instanceof RemoteRequestError && error.kind === "no-answer"

        if (!isUnanswered) throw error

        return { type: "unreachable", error }
      }

      if (!isSuccessStatus(answer.status)) {
        answer.stream.destroy()

        if (answer.status === 404) return { type: "not-found" }

        throw createStatusFailure(
          `Synology Drive download failed with status ${answer.status}`,
          answer.status,
        )
      }

      if (
        isSynologyDownloadErrorContentType(
          toHeaderText(answer.headers["content-type"]),
        )
      ) {
        const downloadErrorPayload = await readText(answer.stream)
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

      return {
        type: "answered",
        value: { stream: answer.stream, headers: answer.headers },
      }
    },
    toNotFoundError: () =>
      new RemoteRequestError(
        "unreadable-answer",
        "Synology Drive answered 404 at every download address",
      ),
  })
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

  const pickedItems = await mapWithConcurrency(
    uniqueItems,
    async (fileId) =>
      getSynologyDriveItem({
        fileId,
        session,
      }),
    SYNOLOGY_DRIVE_SYNC_CONCURRENCY,
  )
  const synchronizeAbleItems = (
    await mapWithConcurrency(
      toTopMostItems(pickedItems, getSynologyDriveItemPath),
      async (item) =>
        toSynchronizeAbleItem({
          connectorId,
          item,
          session,
        }),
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
