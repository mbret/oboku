import {
  isSynologyDriveSessionApiError,
  SynologyDriveApiError,
} from "@oboku/synology"
import { errorToMessage } from "../../../errors/ErrorMessage"

export const toSynologyDriveErrorMessage = (error: unknown) => {
  if (isSynologyDriveSessionApiError(error)) {
    return "The Synology NAS refused the session, for example because the NAS restarted. Connect again."
  }

  if (error instanceof SynologyDriveApiError) {
    return error.apiErrorCode
      ? `Synology Drive answered with error code ${error.apiErrorCode}.`
      : "Synology Drive answered with an error."
  }

  return errorToMessage(error)
}
