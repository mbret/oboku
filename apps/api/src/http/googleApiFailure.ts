import { Common } from "googleapis"
import { isRecord } from "./isRecord.js"
import {
  createStatusFailure,
  SourceRequestError,
} from "./sourceRequestError.js"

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

/** The status Drive answered a refused request with, and its first error's reason. */
const toDriveRefusal = (error: unknown) => {
  const { status, body } = toGoogleApiFailure(error)
  const driveError = isRecord(body) ? body.error : undefined
  const errors = isRecord(driveError) ? driveError.errors : undefined
  const firstError: unknown = Array.isArray(errors) ? errors[0] : undefined
  const reason = isRecord(firstError) ? firstError.reason : undefined

  return { status, reason: typeof reason === "string" ? reason : undefined }
}

const isDriveRateLimitReason = (reason: string | undefined) =>
  reason !== undefined && DRIVE_RATE_LIMIT_REASONS.includes(reason)

/**
 * Throws the failure of a request to Drive, for `.catch`. gaxios puts the
 * answer to a failed request on its error's `response`, and no `response`
 * when the request got no answer. Drive answers some rate limits with a 403
 * and a reason. The failure keeps the error's message only, since the error
 * holds the request's credentials.
 */
export function throwDriveFailure(error: unknown): never {
  if (!(error instanceof Common.GaxiosError)) throw error

  const message = `Drive request failed: ${error.message}`
  const { status, reason } = toDriveRefusal(error)

  if (status === undefined) throw new SourceRequestError("no-answer", message)

  if (isDriveRateLimitReason(reason)) {
    throw new SourceRequestError("rate-limited", message, { status })
  }

  throw createStatusFailure(message, status)
}
