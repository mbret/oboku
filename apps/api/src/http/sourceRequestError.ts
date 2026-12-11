/**
 * Why a request to a source failed:
 * - `no-answer`: no answer, or one that stopped: a refused connection, DNS,
 *   TLS, a reset or a deadline.
 * - `refused`: a 401 or 403, or a sign-in error in the body of the answer.
 * - `not-found`: a 404, or a path the source does not find.
 * - `rate-limited`: a 429, or a rate limit the source states in its answer.
 * - `error-status`: any other error status.
 * - `unreadable-answer`: an answer the client cannot read, such as a page
 *   that is not a feed.
 */
export type SourceRequestKind =
  | "no-answer"
  | "refused"
  | "not-found"
  | "rate-limited"
  | "error-status"
  | "unreadable-answer"

/**
 * A request to a source that failed for a reason of the source. `status` is
 * the error status the source answered with, if it answered one.
 */
export class SourceRequestError extends Error {
  readonly kind: SourceRequestKind
  readonly status: number | undefined

  constructor(
    kind: SourceRequestKind,
    message: string,
    { status, cause }: { status?: number; cause?: unknown } = {},
  ) {
    super(message, { cause })
    this.name = "SourceRequestError"
    this.kind = kind
    this.status = status
  }
}

const toStatusKind = (status: number): SourceRequestKind => {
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

/** The failure of a request that a source answered with the error `status`. */
export const createStatusFailure = (
  message: string,
  status: number,
  cause?: unknown,
) => new SourceRequestError(toStatusKind(status), message, { status, cause })

export const isSuccessStatus = (status: number) => status >= 200 && status < 300

/** What `parse` reads from a source's answer. A parse failure is an `unreadable-answer` that says `failure`. */
export const readAnswer = <TPayload, TAnswer>(
  failure: string,
  parse: (payload: TPayload) => TAnswer,
  payload: TPayload,
) => {
  try {
    return parse(payload)
  } catch (parseFailure) {
    throw new SourceRequestError("unreadable-answer", failure, {
      cause: parseFailure,
    })
  }
}

/** The error status a source answered with, or null. */
export const toAnsweredStatus = (error: unknown) =>
  error instanceof SourceRequestError ? (error.status ?? null) : null

/** Whether the source refused the request, such as a connector's username and password. */
export const isSignInRefused = (error: unknown) =>
  error instanceof SourceRequestError && error.kind === "refused"

/**
 * Whether the server refused the password itself (401). Unlike
 * `isSignInRefused`, a 403 does not count: once a connector signed in, a 403
 * on one file refuses that file, not the password.
 */
export const isPasswordRefused = (error: unknown) =>
  isSignInRefused(error) && toAnsweredStatus(error) === 401
