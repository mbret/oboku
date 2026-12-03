import {
  assertNever,
  ObokuErrorCode,
  ObokuSharedError,
  type SourceType,
} from "@oboku/shared"
import { isSignInRefused, toAnsweredStatus } from "../http/answeredStatus.js"
import { toGoogleApiFailure } from "../http/googleApiFailure.js"
import { isNonPublicAddressError } from "../http/publicAddress.js"
import {
  ConnectorNotConfiguredError,
  ConnectorNotFoundError,
} from "./connectorHelpers.js"
import { FileSizeUnstatedError } from "./sourceFile.js"

/** Why a source that goes through a connector failed. */
export const toConnectorErrorCode = (error: unknown): ObokuErrorCode => {
  if (error instanceof ConnectorNotConfiguredError) {
    return ObokuErrorCode.ERROR_CONNECTOR_NOT_CONFIGURED
  }

  if (error instanceof ConnectorNotFoundError) {
    return ObokuErrorCode.ERROR_PROVIDER_CONNECTION_CONNECTOR_NOT_FOUND
  }

  if (isNonPublicAddressError(error)) {
    return ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED
  }

  if (error instanceof FileSizeUnstatedError) {
    return ObokuErrorCode.ERROR_PROXIED_DOWNLOAD_SIZE_UNKNOWN
  }

  if (toAnsweredStatus(error) === 404) {
    return ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND
  }

  if (isSignInRefused(error)) {
    return ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED
  }

  return ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE
}

/** A web address takes no login, so a refusal counts as any other error of its server. */
export const toWebAddressErrorCode = (error: unknown): ObokuErrorCode =>
  isSignInRefused(error)
    ? ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE
    : toConnectorErrorCode(error)

/**
 * The status a source refused a request with. The Dropbox SDK and
 * `MicrosoftGraphError`, for OneDrive, put it on the error. gaxios, for
 * Drive, puts it on the error's `response`.
 */
const toRefusedStatus = (error: unknown) =>
  toAnsweredStatus(error) ?? toGoogleApiFailure(error).status

/** OneDrive's client turns a 404 into this error, which carries no status. */
const isResourceNotFoundError = (error: unknown) =>
  error instanceof ObokuSharedError &&
  error.code === ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND

const toAccountSourceErrorCode = (error: unknown): ObokuErrorCode => {
  const refusedStatus = toRefusedStatus(error)

  if (refusedStatus === 404 || isResourceNotFoundError(error)) {
    return ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND
  }

  if (refusedStatus === 429) {
    return ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED
  }

  const isAccessRefused = refusedStatus === 401 || refusedStatus === 403

  return isAccessRefused
    ? ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED
    : ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN
}

/** Why a request of oboku's server to a source of type `sourceType` failed. */
export const toSourceErrorCode = (
  sourceType: SourceType,
  error: unknown,
): ObokuErrorCode => {
  switch (sourceType) {
    case "webdav":
    case "synology-drive":
    case "koofr":
    case "server":
    case "opds":
      return toConnectorErrorCode(error)
    case "URI":
      return toWebAddressErrorCode(error)
    case "DRIVE":
    case "dropbox":
    case "one-drive":
    case "file":
      return toAccountSourceErrorCode(error)
    default:
      return assertNever(sourceType)
  }
}

/**
 * Throws a failure of a source of type `sourceType` again, as an
 * `ObokuSharedError` with the code of `toSourceErrorCode`.
 */
export const throwSourceError = (sourceType: SourceType) =>
  function throwWithSourceErrorCode(error: unknown): never {
    throw new ObokuSharedError(toSourceErrorCode(sourceType, error), error)
  }
