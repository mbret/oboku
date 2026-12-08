import {
  assertNever,
  isDropboxPathNotFound,
  ObokuErrorCode,
  ObokuSharedError,
  type SourceType,
} from "@oboku/shared"
import {
  isSignInRefused,
  toAnsweredStatus,
  UnusableAnswerError,
} from "../http/answeredStatus.js"
import {
  isDriveRateLimitReason,
  toDriveRefusal,
  toGoogleApiFailure,
} from "../http/googleApiFailure.js"
import { isRecord } from "../http/isRecord.js"
import { isNonPublicAddressError } from "../http/publicAddress.js"
import {
  ConnectorNotConfiguredError,
  ConnectorNotFoundError,
} from "./connectorHelpers.js"
import { SourceStalledError } from "./failOnceSourceStalls.js"
import { FileSizeUnstatedError } from "./sourceFile.js"
import type { SourcePlugin } from "./types.js"

const UNANSWERED_REQUEST_ERROR_NAMES = [
  "AbortError",
  "TimeoutError",
  "FetchError",
]

/**
 * Whether a request got no answer, or an answer that stopped. Node names a
 * failed connection, DNS lookup or TLS handshake with a string `code`, which
 * axios, node-fetch and `toRequestFailure` keep. A deadline or a cancel ends a
 * request with an `AbortError` or a `TimeoutError`, and node-fetch, under the
 * webdav library, names its other failures `FetchError`.
 *
 * A Node programmer error, such as `ERR_INVALID_ARG_TYPE`, also carries a
 * string `code`, and so do `ObokuSharedError` and `NonPublicAddressError`,
 * which `toSourceErrorCode` reads first.
 */
const isUnansweredRequest = (error: unknown) =>
  error instanceof SourceStalledError ||
  (isRecord(error) &&
    (typeof error.code === "string" ||
      (typeof error.name === "string" &&
        UNANSWERED_REQUEST_ERROR_NAMES.includes(error.name))))

const toConnectorErrorCode = (error: unknown): ObokuErrorCode => {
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

  const isServerFailure =
    isUnansweredRequest(error) ||
    toAnsweredStatus(error) !== null ||
    error instanceof UnusableAnswerError

  return isServerFailure
    ? ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE
    : ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN
}

/** Koofr has one address, so a failure that Koofr does not explain is a failure of Koofr, not of an address the user entered. */
const toKoofrErrorCode = (error: unknown): ObokuErrorCode => {
  const connectorErrorCode = toConnectorErrorCode(error)
  const isUnexplainedFailure =
    connectorErrorCode ===
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE

  return isUnexplainedFailure
    ? ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN
    : connectorErrorCode
}

/** A web address takes no login, so a refusal counts as any other error of its server. */
const toWebAddressErrorCode = (error: unknown): ObokuErrorCode =>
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

const toAccountSourceErrorCode = (error: unknown): ObokuErrorCode => {
  const refusedStatus = toRefusedStatus(error)

  if (refusedStatus === 404) {
    return ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND
  }

  const isRateLimited =
    refusedStatus === 429 ||
    isDriveRateLimitReason(toDriveRefusal(error).reason)

  if (isRateLimited) {
    return ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED
  }

  const isAccessRefused = refusedStatus === 401 || refusedStatus === 403

  return isAccessRefused
    ? ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED
    : ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN
}

const toDropboxErrorCode = (error: unknown): ObokuErrorCode =>
  isDropboxPathNotFound(error)
    ? ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND
    : toAccountSourceErrorCode(error)

/**
 * Why a request to a source of type `sourceType` failed. For a source that
 * goes through a connector with an address the user entered, the server is at
 * fault only when the request got no answer, an error status, or an answer
 * that it cannot use (`UnusableAnswerError`). Any other error, such as a
 * CouchDB read or a bug, is an unknown failure.
 * An `ObokuSharedError` keeps its code.
 */
export const toSourceErrorCode = (
  sourceType: SourceType,
  error: unknown,
): ObokuErrorCode => {
  if (error instanceof ObokuSharedError) return error.code

  switch (sourceType) {
    case "webdav":
    case "synology-drive":
    case "server":
    case "opds":
      return toConnectorErrorCode(error)
    case "koofr":
      return toKoofrErrorCode(error)
    case "URI":
      return toWebAddressErrorCode(error)
    case "dropbox":
      return toDropboxErrorCode(error)
    case "DRIVE":
    case "one-drive":
    case "file":
      return toAccountSourceErrorCode(error)
    default:
      return assertNever(sourceType)
  }
}

const toSourceRequest = <TArgs extends unknown[], TAnswer>(
  sourceType: SourceType,
  request: (...args: TArgs) => Promise<TAnswer>,
) =>
  async function requestSourceWithErrorCode(...args: TArgs) {
    try {
      return await request(...args)
    } catch (error) {
      throw new ObokuSharedError(toSourceErrorCode(sourceType, error), error)
    }
  }

/**
 * `plugin`, with each member that requests the source rejecting with an
 * `ObokuSharedError` that says why the request failed. `toLinkIdentity` and
 * `toShelfIdentity` request nothing from the source, so they keep their
 * errors. Every member of `SourcePlugin` is listed, so a new required member
 * does not compile until it is listed.
 */
export const withSourceErrorCodes = <T extends SourceType>(
  sourceType: T,
  plugin: SourcePlugin<T>,
): SourcePlugin<T> => ({
  type: plugin.type,
  toLinkIdentity: plugin.toLinkIdentity,
  toShelfIdentity: plugin.toShelfIdentity,
  getFolderMetadata: toSourceRequest(sourceType, plugin.getFolderMetadata),
  getFileMetadata: toSourceRequest(sourceType, plugin.getFileMetadata),
  download: toSourceRequest(sourceType, plugin.download),
  sync: toSourceRequest(sourceType, plugin.sync),
  findMovedLinks: toSourceRequest(sourceType, plugin.findMovedLinks),
})
