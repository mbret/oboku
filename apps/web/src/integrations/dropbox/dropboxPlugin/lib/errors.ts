import { DropboxResponseError } from "dropbox"

const isDropboxResponseError = (
  error: unknown,
): error is DropboxResponseError<unknown> =>
  error instanceof DropboxResponseError

/**
 * Whether Dropbox may answer a later request: a rate limit or a server error,
 * as https://www.dropbox.com/developers/documentation/http/documentation#error-handling
 * lists them.
 */
export const isTemporaryDropboxError = (error: unknown) =>
  isDropboxResponseError(error) && (error.status === 429 || error.status >= 500)

/** Dropbox refused the access token, such as an expired one. */
export const isDropboxSessionError = (error: unknown) =>
  isDropboxResponseError(error) && error.status === 401

export const toDropboxUserError = (error: unknown) => {
  if (isDropboxSessionError(error)) {
    return new Error("Dropbox ended the session. Connect again.")
  }

  if (isDropboxResponseError(error)) {
    return new Error(`Dropbox answered with the status ${error.status}.`)
  }

  return error
}
