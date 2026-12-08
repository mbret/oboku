import { isRecord } from "./isRecord.js"

/** The server answered, but not with what the request asks for: not a feed, an API error, no API at any of its addresses. */
export class UnusableAnswerError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = "UnusableAnswerError"
  }
}

/** The status a server answered with, which the errors of the WebDAV client and of `requestUserAddress`'s callers carry. */
export const toAnsweredStatus = (error: unknown) =>
  isRecord(error) && typeof error.status === "number" ? error.status : null

const UNAUTHORIZED_STATUSES = [401, 403]

/** Whether the server refused the connector's username and password. */
export const isSignInRefused = (error: unknown) => {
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
