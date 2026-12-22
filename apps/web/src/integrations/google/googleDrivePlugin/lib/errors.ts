import { t } from "@lingui/core/macro"
import { isDriveResponseError } from "./useDriveFilesGet"

export class GapiNotAvailableError extends Error {
  constructor() {
    super("GapiNotAvailableError")
  }
}

/** Drive's reasons for a 403 that a later request may not get. */
const DRIVE_RATE_LIMIT_REASONS: ReadonlyArray<string> = [
  "rateLimitExceeded",
  "userRateLimitExceeded",
]

/**
 * Whether Drive may answer a later request, as the errors that
 * https://developers.google.com/workspace/drive/api/guides/handle-errors
 * says to retry with exponential backoff.
 */
export const isTemporaryGoogleDriveError = (error: unknown) => {
  if (!isDriveResponseError(error)) return false

  const status = error.status ?? 0
  const isRateLimited =
    status === 429 ||
    !!error.result?.error?.errors?.some(
      ({ reason }) =>
        reason !== undefined && DRIVE_RATE_LIMIT_REASONS.includes(reason),
    )
  const isServerError = status >= 500

  return isRateLimited || isServerError
}

export const toGoogleDriveUserError = (error: unknown) => {
  if (!isDriveResponseError(error)) return error

  const status = String(error.status)

  return new Error(
    error.result?.error?.message ??
      t`Google Drive answered with the status ${status}.`,
  )
}
