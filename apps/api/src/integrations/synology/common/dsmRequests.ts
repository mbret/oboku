import {
  buildApiUrls,
  isSynologyDownloadErrorContentType,
  isSynologySessionApiError,
  isSynologySignInRefusedApiError,
  parseSynologyDownloadFailure,
  parseSynologyLoginPayload,
  requestFirstAnsweringSynologyApiAddress,
  SynologyApiError,
  type SynologyApiEndpoint,
  type SynologySession,
  type SynologySessionAuth,
} from "@oboku/synology"
import axios, { type AxiosError, type AxiosResponse } from "axios"
import { text as readText } from "node:stream/consumers"
import {
  createStatusFailure,
  isSuccessStatus,
  readAnswer,
  RemoteRequestError,
} from "../../../http/remoteRequestError.js"
import { toAxiosRequestFailure } from "../../../http/requestFailure.js"
import { getUserAddressRequestOptions } from "../../../http/userAddressAgents.js"
import {
  requestUserAddress,
  toHeaderText,
  UNCOMPRESSED_ANSWER_HEADERS,
} from "../../../http/userAddressRequest.js"

/** The most requests that a library sync sends to a NAS at the same time. */
export const SYNOLOGY_SYNC_CONCURRENCY = 2

export type SynologyRequestSession = SynologySession & {
  allowSelfSigned?: boolean
}

/** The session that the app sends to a Synology route of the API. */
export const toSynologyRequestSession = ({
  url,
  sid,
  allowSelfSigned,
}: {
  url: string
  sid: string
  allowSelfSigned?: boolean
}): SynologyRequestSession => ({
  auth: { baseUrl: url },
  sid,
  allowSelfSigned,
})

const isAxiosNetworkError = (error: unknown): error is AxiosError =>
  axios.isAxiosError(error) && !error.response

const UNUSABLE_ANSWER =
  "DSM answered with an error or with a payload it does not know"

/**
 * The parsed answer of DSM to `params`, from the first API address of
 * `baseUrl` that answers other than 404.
 */
export const requestSynologyJson = async <T>({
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
          `DSM request failed for ${url.origin}`,
          error,
          signal,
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
        `DSM request failed with status ${response.status}`,
        response.status,
      )
    },
    toNotFoundError: function toApiNotFoundError() {
      return new RemoteRequestError(
        "unreadable-answer",
        "DSM answered 404 at every API address",
      )
    },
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
 * DSM could not read the item, such as a deleted one.
 */
export function throwItemReadFailure(error: unknown): never {
  const answeredApiError = toAnsweredApiError(error)

  if (!answeredApiError) throw error

  throw isSynologySessionApiError(answeredApiError)
    ? new RemoteRequestError("refused", "DSM ended the session", {
        cause: error,
      })
    : new RemoteRequestError("not-found", "DSM could not read the item", {
        cause: error,
      })
}

/** The error code that DSM answered for an item read that `throwItemReadFailure` failed. */
export const toItemReadApiError = (error: unknown) =>
  error instanceof RemoteRequestError
    ? toAnsweredApiError(error.cause)
    : undefined

/**
 * Opens a session on the NAS of `auth` with `loginParams`, the parameters of a
 * DSM sign-in to one session name.
 */
export const signInSynology = async ({
  allowSelfSigned,
  auth,
  loginParams,
  signal,
}: {
  allowSelfSigned?: boolean
  auth: SynologySessionAuth
  loginParams: URLSearchParams
  signal?: AbortSignal
}): Promise<SynologyRequestSession> => {
  const { sid } = await requestSynologyJson({
    allowSelfSigned,
    baseUrl: auth.baseUrl,
    endpoint: "auth.cgi",
    params: loginParams,
    parse: parseSynologyLoginPayload,
    signal,
  }).catch(function throwSignInRefusal(error: unknown): never {
    throw isSignInRefusedAnswer(error)
      ? new RemoteRequestError("refused", "DSM refused the sign-in", {
          cause: error,
        })
      : error
  })

  return {
    allowSelfSigned,
    auth,
    sid,
  }
}

type DownloadedFile = Pick<
  Awaited<ReturnType<typeof requestUserAddress>>,
  "headers" | "stream"
>

const parseDownloadErrorCode = (payloadText: string) =>
  parseSynologyDownloadFailure(JSON.parse(payloadText))?.code

/**
 * The file stream of the first of `urls` that answers other than 404. DSM
 * answers a refused download with a JSON error instead of the file.
 */
export const downloadSynologyStream = async ({
  allowSelfSigned,
  urls,
}: {
  allowSelfSigned?: boolean
  urls: readonly string[]
}) => {
  return requestFirstAnsweringSynologyApiAddress<string, DownloadedFile>({
    urls,
    request: async function downloadFromAddress(urlText) {
      const url = new URL(urlText)
      let answer: Awaited<ReturnType<typeof requestUserAddress>>

      try {
        answer = await requestUserAddress({
          url,
          request: `DSM download from ${url.origin}`,
          headers: {
            Accept: "application/octet-stream",
            ...UNCOMPRESSED_ANSWER_HEADERS,
          },
          allowSelfSigned,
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
          `DSM download failed with status ${answer.status}`,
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
            ? `synology_download_failed:${downloadErrorCode}`
            : "synology_download_failed",
        )
      }

      return {
        type: "answered",
        value: { stream: answer.stream, headers: answer.headers },
      }
    },
    toNotFoundError: function toDownloadNotFoundError() {
      return new RemoteRequestError(
        "unreadable-answer",
        "DSM answered 404 at every download address",
      )
    },
  })
}
