import { t } from "@lingui/core/macro"
import { ObokuErrorCode } from "@oboku/shared"
import { hasApiErrorCode } from "../../../errors/errors.shared"

/** The webdav client fails an answer of the server with its status. */
const hasWebdavStatus = (error: unknown, status: number) =>
  error instanceof Error && "status" in error && error.status === status

/** A 403 refuses one item, not the username and password. */
const isCredentialsRefused = (error: unknown) => hasWebdavStatus(error, 401)

/**
 * The browser fails a request with a `TypeError` when it cannot reach the
 * server, or when the server refuses requests from the browser (CORS).
 */
const isServerUnreachableFromBrowser = (error: unknown) =>
  error instanceof TypeError

/** The server, or oboku's server for it, does not find the path. */
export const isWebdavNotFoundError = (error: unknown) =>
  hasApiErrorCode(error, ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND) ||
  hasWebdavStatus(error, 404)

export const toWebdavUserError = (error: unknown) => {
  if (isCredentialsRefused(error)) {
    return new Error(
      t`The server refused the username and password of the connector. Check the connector.`,
    )
  }

  if (isServerUnreachableFromBrowser(error)) {
    return new Error(
      t`The browser could not reach the server. Check the address of the connector. If the server refuses requests from the browser (CORS), use oboku's server as a proxy in the connector.`,
    )
  }

  return error
}
