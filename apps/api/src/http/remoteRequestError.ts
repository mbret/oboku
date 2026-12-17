/**
 * Why a request to a remote server failed:
 * - `no-answer`: no answer, or one that stopped: a refused connection, DNS,
 *   TLS or a reset. Also an address that the client cannot request, such as
 *   one that is not http(s).
 * - `timed-out`: the deadline of the request's signal passed before the
 *   answer ended.
 * - `refused`: a 401 or 403, or a sign-in error in the body of the answer.
 * - `not-found`: a 404, or a path the server does not find.
 * - `rate-limited`: a 429, or a rate limit the server states in its answer.
 * - `error-status`: any other error status.
 * - `unreadable-answer`: an answer the client cannot use, such as a page
 *   that is not a feed, an error code in the body of the answer, or too many
 *   redirects.
 */
export type RemoteRequestKind =
  | "no-answer"
  | "timed-out"
  | "refused"
  | "not-found"
  | "rate-limited"
  | "error-status"
  | "unreadable-answer"

/**
 * A request to a remote server that failed for a reason of that server.
 * `status` is the error status the server answered with, if it answered one.
 */
export class RemoteRequestError extends Error {
  readonly kind: RemoteRequestKind
  readonly status: number | undefined

  constructor(
    kind: RemoteRequestKind,
    message: string,
    { status, cause }: { status?: number; cause?: unknown } = {},
  ) {
    super(message, { cause })
    this.name = "RemoteRequestError"
    this.kind = kind
    this.status = status
  }
}

const toStatusKind = (status: number): RemoteRequestKind => {
  switch (status) {
    case 404:
      return "not-found"
    case 401:
    case 403:
      return "refused"
    case 429:
      return "rate-limited"
    default:
      return "error-status"
  }
}

/** Whether `reason` is a `TimeoutError`, the reason that `AbortSignal.timeout` aborts with. */
export const isDeadlineReason = (reason: unknown): reason is DOMException =>
  reason instanceof DOMException && reason.name === "TimeoutError"

/** The failure of a request that a server answered with the error `status`. */
export const createStatusFailure = (
  message: string,
  status: number,
  cause?: unknown,
) => new RemoteRequestError(toStatusKind(status), message, { status, cause })

export const isSuccessStatus = (status: number) => status >= 200 && status < 300

/** What `parse` reads from a server's answer. A parse failure is an `unreadable-answer` that says `failure`. */
export const readAnswer = <TPayload, TAnswer>(
  failure: string,
  parse: (payload: TPayload) => TAnswer,
  payload: TPayload,
) => {
  try {
    return parse(payload)
  } catch (parseFailure) {
    throw new RemoteRequestError("unreadable-answer", failure, {
      cause: parseFailure,
    })
  }
}

/** The error status a server answered with, or null. */
export const toAnsweredStatus = (error: unknown) =>
  error instanceof RemoteRequestError ? (error.status ?? null) : null

/** Why a request to a remote server failed, or undefined for an error that is not a `RemoteRequestError`. */
export const toRemoteRequestKind = (error: unknown) =>
  error instanceof RemoteRequestError ? error.kind : undefined

export const isRefused = (error: unknown) =>
  toRemoteRequestKind(error) === "refused"

/**
 * Whether the server refused the password itself (401). Unlike
 * `isRefused`, a 403 does not count: once a connector signed in, a 403 on
 * one file refuses that file, not the password.
 */
export const isPasswordRefused = (error: unknown) =>
  isRefused(error) && toAnsweredStatus(error) === 401
