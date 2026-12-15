import { isSynologySessionApiError, SynologyApiError } from "@oboku/synology"
import { isSynologyAuthenticationError } from "./client"

/** The NAS ended or refused the session, so the user must connect again. */
export const isSynologySessionError = (error: unknown) =>
  isSynologySessionApiError(error) || isSynologyAuthenticationError(error)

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
