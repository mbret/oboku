import {
  isSynologyDriveSessionApiError,
  SynologyDriveApiError,
} from "@oboku/synology"
import { isSynologyDriveAuthenticationError } from "./client"

/** The NAS ended or refused the session, so the user must connect again. */
export const isSynologyDriveSessionError = (error: unknown) =>
  isSynologyDriveSessionApiError(error) ||
  isSynologyDriveAuthenticationError(error)

export const toSynologyDriveUserError = (error: unknown) => {
  if (isSynologyDriveSessionError(error)) {
    return new Error(
      "The Synology NAS refused the session, for example because the NAS restarted. Connect again.",
    )
  }

  if (error instanceof SynologyDriveApiError) {
    return new Error(
      error.apiErrorCode
        ? `Synology Drive answered with error code ${error.apiErrorCode}.`
        : "Synology Drive answered with an error.",
    )
  }

  return error
}
