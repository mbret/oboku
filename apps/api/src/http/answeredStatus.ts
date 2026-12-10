import { isRecord } from "./isRecord.js"

/** The server answered, but with nothing the request can use, such as a page that is not a feed, an API error or too many redirects. */
export class UnusableAnswerError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = "UnusableAnswerError"
  }
}

/** What `parse` reads from a server's answer. A parse failure is an `UnusableAnswerError` that says `failure`. */
export const readAnswer = <TPayload, TAnswer>(
  failure: string,
  parse: (payload: TPayload) => TAnswer,
  payload: TPayload,
) => {
  try {
    return parse(payload)
  } catch (parseFailure) {
    throw new UnusableAnswerError(failure, { cause: parseFailure })
  }
}

export const isSuccessStatus = (status: number) => status >= 200 && status < 300

/** An error that holds the status a server answered with, as `toAnsweredStatus` reads it. */
export const createAnsweredStatusError = (request: string, status: number) =>
  Object.assign(new Error(`${request} failed with status ${status}`), {
    status,
  })

/** The status a server answered with, which the WebDAV client's errors and `createAnsweredStatusError` carry. */
export const toAnsweredStatus = (error: unknown) =>
  isRecord(error) && typeof error.status === "number" ? error.status : null

/** The server refused the connector's username and password in the body of its answer, not with its status. */
export class SignInRefusedError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = "SignInRefusedError"
  }
}

const UNAUTHORIZED_STATUSES = [401, 403]

/** Whether the server refused the connector's username and password. */
export const isSignInRefused = (error: unknown) => {
  if (error instanceof SignInRefusedError) return true

  const answeredStatus = toAnsweredStatus(error)

  return (
    answeredStatus !== null && UNAUTHORIZED_STATUSES.includes(answeredStatus)
  )
}

/**
 * Whether the server refused the password itself (401). Unlike
 * `isSignInRefused`, a 403 does not count: once a connector signed in, a 403
 * on one file refuses that file, not the password.
 */
export const isPasswordRefused = (error: unknown) =>
  toAnsweredStatus(error) === 401
