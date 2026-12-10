import {
  assertNever,
  isDropboxPathNotFound,
  KoofrAnswerError,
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
import { isNonPublicAddressError } from "../http/publicAddress.js"
import { isUnansweredRequest } from "../http/requestFailure.js"
import {
  ConnectorNotConfiguredError,
  ConnectorNotFoundError,
} from "./connectorHelpers.js"
import { SourceStalledError } from "./failOnceSourceStalls.js"
import { FileSizeUnstatedError } from "./sourceFile.js"
import type { SourcePlugin } from "./types.js"

/** Whether a request to a source got no answer, an answer that stopped, or an answer that its client cannot read. */
const isRequestFailure = (error: unknown) =>
  error instanceof SourceStalledError ||
  isUnansweredRequest(error) ||
  error instanceof UnusableAnswerError

const toConnectorErrorCode = (error: unknown): ObokuErrorCode | undefined => {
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
    isRequestFailure(error) || toAnsweredStatus(error) !== null

  return isServerFailure
    ? ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE
    : undefined
}

/** Koofr has one address, so a failure that Koofr does not explain is a failure of Koofr, not of an address the user entered. */
const toKoofrErrorCode = (error: unknown): ObokuErrorCode | undefined => {
  const connectorErrorCode = toConnectorErrorCode(error)
  const isUnexplainedFailure =
    error instanceof KoofrAnswerError ||
    connectorErrorCode ===
      ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE

  return isUnexplainedFailure
    ? ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN
    : connectorErrorCode
}

/**
 * oboku runs the WebDAV server of the `server` source itself, at an address
 * that the user never enters, so a failure of that server is oboku's own.
 */
const toServerSourceErrorCode = (
  error: unknown,
): ObokuErrorCode | undefined => {
  const connectorErrorCode = toConnectorErrorCode(error)
  const isServerFailure =
    connectorErrorCode ===
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE

  return isServerFailure ? undefined : connectorErrorCode
}

/** A web address takes no login, so a refusal counts as any other error of its server. */
const toWebAddressErrorCode = (error: unknown): ObokuErrorCode | undefined =>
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

const toAccountSourceErrorCode = (
  error: unknown,
): ObokuErrorCode | undefined => {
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

  if (isAccessRefused) {
    return ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED
  }

  const isProviderFailure =
    refusedStatus !== undefined || isRequestFailure(error)

  return isProviderFailure ? ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN : undefined
}

const toDropboxErrorCode = (error: unknown): ObokuErrorCode | undefined =>
  isDropboxPathNotFound(error)
    ? ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND
    : toAccountSourceErrorCode(error)

/**
 * Why a request to a source of type `sourceType` failed. The source failed
 * only when the request got no answer, an error status, or an answer that it
 * cannot use (`UnusableAnswerError`). Any other error, such as a failed
 * CouchDB read or a bug, has no code: the source did not cause it. Neither has a failure of
 * the `server` source's WebDAV server, which is oboku's own.
 * An `ObokuSharedError` keeps its code.
 */
export const toSourceErrorCode = (
  sourceType: SourceType,
  error: unknown,
): ObokuErrorCode | undefined => {
  if (error instanceof ObokuSharedError) return error.code

  switch (sourceType) {
    case "webdav":
    case "synology-drive":
    case "opds":
      return toConnectorErrorCode(error)
    case "server":
      return toServerSourceErrorCode(error)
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
      const sourceErrorCode = toSourceErrorCode(sourceType, error)
      const isSourceFailure = sourceErrorCode !== undefined

      if (!isSourceFailure) throw error

      throw new ObokuSharedError(sourceErrorCode, error)
    }
  }

/**
 * `plugin`, with each member that requests the source rejecting with an
 * `ObokuSharedError` that says why the source failed. An error the source did
 * not cause stays as it is. `toLinkIdentity` and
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
