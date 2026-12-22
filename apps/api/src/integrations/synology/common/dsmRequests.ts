import {
  buildApiUrls,
  isSynologyDownloadErrorContentType,
  isSynologySessionApiError,
  isSynologySignInRefusedApiError,
  parseSynologyDownloadFailure,
  parseSynologyLoginPayload,
  requestFirstAnsweringSynologyApiAddress,
  SynologyApiError,
  type SynologyApiAddressAnswer,
  type SynologyApiEndpoint,
  type SynologySession,
  type SynologySessionAuth,
} from "@oboku/synology"
import { addAbortSignal, type Readable } from "node:stream"
import { text as readText } from "node:stream/consumers"
import {
  createStatusFailure,
  isSuccessStatus,
  readAnswer,
  RemoteRequestError,
  toRemoteRequestKind,
} from "../../../http/remoteRequestError.js"
import { settleUnlessAborted } from "../../../http/settleUnlessAborted.js"
import {
  requestUserAddress,
  toHeaderText,
  UNCOMPRESSED_ANSWER_HEADERS,
} from "../../../http/userAddressRequest.js"
import { CONNECTOR_READ_DEADLINE_MS } from "../../plugins/connectorHelpers.js"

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

const UNUSABLE_ANSWER =
  "DSM answered with an error or with a payload it does not know"

type UserAddressAnswer = Awaited<ReturnType<typeof requestUserAddress>>

/** The text of an answer of DSM that is not a file, which fails as timed out when DSM does not finish it. */
const readAnswerText = (stream: Readable) => {
  const deadline = AbortSignal.timeout(CONNECTOR_READ_DEADLINE_MS)

  return settleUnlessAborted(
    readText(addAbortSignal(deadline, stream)),
    deadline,
  )
}

/**
 * What `read` reads from the success answer of DSM at `url`. An address that
 * gives no answer, or that answers 404, makes
 * `requestFirstAnsweringSynologyApiAddress` try the next one.
 */
async function requestApiAddress<T>({
  url,
  request,
  headers,
  allowSelfSigned,
  signal,
  read,
}: {
  url: URL
  request: string
  headers: Record<string, string>
  allowSelfSigned?: boolean
  signal?: AbortSignal
  read: (answer: UserAddressAnswer) => Promise<T>
}): Promise<SynologyApiAddressAnswer<T>> {
  try {
    const answer = await requestUserAddress({
      url,
      request,
      headers,
      allowSelfSigned,
      signal,
    })

    if (!isSuccessStatus(answer.status)) {
      answer.stream.destroy()

      if (answer.status === 404) return { type: "not-found" }

      throw createStatusFailure(
        `${request} failed with status ${answer.status}`,
        answer.status,
      )
    }

    return { type: "answered", value: await read(answer) }
  } catch (error) {
    const isUnanswered = toRemoteRequestKind(error) === "no-answer"

    if (!isUnanswered) throw error

    return { type: "unreachable", error }
  }
}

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
}) => {
  const parsePayloadText = (payloadText: string) =>
    parse(JSON.parse(payloadText))

  return requestFirstAnsweringSynologyApiAddress<URL, T>({
    urls: buildApiUrls(baseUrl, endpoint),
    request: function requestJsonFromAddress(url) {
      url.search = params.toString()

      return requestApiAddress({
        url,
        request: `DSM request to ${url.origin}`,
        headers: { Accept: "application/json" },
        allowSelfSigned,
        signal,
        read: async function readJsonPayload({ stream }) {
          const payloadText = await readAnswerText(stream)

          return readAnswer(UNUSABLE_ANSWER, parsePayloadText, payloadText)
        },
      })
    },
    toNotFoundError: function toApiNotFoundError() {
      return new RemoteRequestError(
        "unreadable-answer",
        "DSM answered 404 at every API address",
      )
    },
  })
}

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

const parseDownloadErrorCode = (payloadText: string) =>
  parseSynologyDownloadFailure(JSON.parse(payloadText))?.code

async function readDownloadedFile({ headers, stream }: UserAddressAnswer) {
  if (
    isSynologyDownloadErrorContentType(toHeaderText(headers["content-type"]))
  ) {
    const downloadErrorPayload = await readAnswerText(stream)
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

  return { stream, headers }
}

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
  return requestFirstAnsweringSynologyApiAddress({
    urls,
    request: function downloadFromAddress(urlText) {
      const url = new URL(urlText)

      return requestApiAddress({
        url,
        request: `DSM download from ${url.origin}`,
        headers: {
          Accept: "application/octet-stream",
          ...UNCOMPRESSED_ANSWER_HEADERS,
        },
        allowSelfSigned,
        read: readDownloadedFile,
      })
    },
    toNotFoundError: function toDownloadNotFoundError() {
      return new RemoteRequestError(
        "unreadable-answer",
        "DSM answered 404 at every download address",
      )
    },
  })
}
