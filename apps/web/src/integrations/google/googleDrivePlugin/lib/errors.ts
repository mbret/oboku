import { isDriveResponseError } from "./useDriveFilesGet"

export class GapiNotAvailableError extends Error {
  constructor() {
    super("GapiNotAvailableError")
  }
}

export const toGoogleDriveUserError = (error: unknown) =>
  isDriveResponseError(error)
    ? new Error(
        error.result?.error?.message ??
          `Google Drive answered with the status ${error.status}.`,
      )
    : error
