import { DropboxResponseError } from "dropbox"
import { isDropboxPathNotFound } from "@oboku/shared"
import { toFetchFailure } from "../../http/fetchFailure.js"
import {
  createStatusFailure,
  RemoteRequestError,
} from "../../http/remoteRequestError.js"

/**
 * Throws the failure of a request to Dropbox, for `.catch`. The SDK throws a
 * `DropboxResponseError` for an answer with a failed status, and passes on
 * the errors of `fetch`.
 */
export function throwDropboxFailure(error: unknown): never {
  if (!(error instanceof DropboxResponseError)) throw toFetchFailure(error)

  const message = `Dropbox request failed with status ${error.status}`

  if (isDropboxPathNotFound(error)) {
    throw new RemoteRequestError("not-found", message, {
      status: error.status,
      cause: error,
    })
  }

  throw createStatusFailure(message, error.status, error)
}
