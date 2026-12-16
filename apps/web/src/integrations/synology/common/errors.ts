import { ObokuErrorCode } from "@oboku/shared"
import { isSynologySessionApiError, SynologyApiError } from "@oboku/synology"
import { hasApiErrorCode } from "../../../errors/errors.shared"
import { isSynologyAuthenticationError } from "./client"

/** The NAS ended or refused the session, so the user must connect again. */
export const isSynologySessionError = (error: unknown) =>
  isSynologySessionApiError(error) || isSynologyAuthenticationError(error)

/**
 * The NAS could not read an item, such as a deleted one: it answered an error
 * code other than a session one, or oboku's server did not find the item.
 */
export const isSynologyItemNotReadableError = (error: unknown) =>
  (error instanceof SynologyApiError && !isSynologySessionApiError(error)) ||
  hasApiErrorCode(error, ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND)

export const toSynologyUserError = (error: unknown) => {
  if (isSynologySessionError(error)) {
    return new Error(
      "The Synology NAS refused the session, for example because the NAS restarted. Connect again.",
    )
  }

  if (error instanceof SynologyApiError) {
    return new Error(
      error.apiErrorCode
        ? `The Synology NAS answered with error code ${error.apiErrorCode}.`
        : "The Synology NAS answered with an error.",
    )
  }

  return error
}
