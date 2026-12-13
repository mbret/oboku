import { Common } from "googleapis"
import { isRecord } from "../../http/isRecord.js"
import {
  createStatusFailure,
  RemoteRequestError,
} from "../../http/remoteRequestError.js"

/**
 * The answer a failed Google API request got, as gaxios attaches it to its
 * error: its status, and its body when gaxios parsed one, which it never
 * does for a streamed answer. Read it rather than keep the error, whose
 * config carries the request's credentials.
 */
export const toGoogleApiFailure = (error: unknown) => {
  const response = isRecord(error) ? error.response : undefined

  return {
    status:
      isRecord(response) && typeof response.status === "number"
        ? response.status
        : undefined,
    body: isRecord(response) ? response.data : undefined,
  }
}

/** Drive's reasons for a 403 that a later request may not get. */
const DRIVE_RATE_LIMIT_REASONS: ReadonlyArray<string> = [
  "rateLimitExceeded",
  "userRateLimitExceeded",
]

/** The reason of the first error in the body of Drive's answer. */
const toDriveErrorReason = (body: unknown) => {
  const driveError = isRecord(body) ? body.error : undefined
  const errors = isRecord(driveError) ? driveError.errors : undefined
  const firstError: unknown = Array.isArray(errors) ? errors[0] : undefined
  const reason = isRecord(firstError) ? firstError.reason : undefined

  return typeof reason === "string" ? reason : undefined
}

const isDriveRateLimitReason = (reason: string | undefined) =>
  reason !== undefined && DRIVE_RATE_LIMIT_REASONS.includes(reason)

/**
 * Throws the failure of a request to Drive, for `.catch`. gaxios wraps each
 * failure of the request in a `GaxiosError`, with a `response` only when
 * Drive answered. The failure keeps only the error's message: the error
 * holds the request, and only gaxios's redactor keeps the access token out
 * of it.
 */
export function throwDriveFailure(error: unknown): never {
  if (!(error instanceof Common.GaxiosError)) throw error

  const message = `Drive request failed: ${error.message}`
  const { status } = error

  if (status === undefined) throw new RemoteRequestError("no-answer", message)

  if (isDriveRateLimitReason(toDriveErrorReason(error.response?.data))) {
    throw new RemoteRequestError("rate-limited", message, { status })
  }

  throw createStatusFailure(message, status)
}
