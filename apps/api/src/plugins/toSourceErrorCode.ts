import {
  ObokuErrorCode,
  ObokuSharedError,
  type SourceType,
} from "@oboku/shared"
import { NonPublicAddressError } from "../http/publicAddress.js"
import {
  RemoteRequestError,
  type RemoteRequestKind,
} from "../http/remoteRequestError.js"
import { FileSizeUnstatedError } from "./sourceFile.js"
import type { SourcePlugin } from "./types.js"

type ErrorCodesByKind = Record<RemoteRequestKind, ObokuErrorCode | undefined>

/** The user entered the server's address, so a failure other than a refusal or a missing file asks to check it. */
const CONNECTOR_ERROR_CODES: ErrorCodesByKind = {
  "no-answer": ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  refused: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  "not-found": ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  "rate-limited": ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  "error-status": ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  "unreadable-answer":
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
}

/** A web address takes no login, so a refusal counts as any other error of its server. */
const WEB_ADDRESS_ERROR_CODES: ErrorCodesByKind = {
  ...CONNECTOR_ERROR_CODES,
  refused: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
}

/** Koofr has one address, so a failure that Koofr does not explain is a failure of Koofr, not of an address the user entered. */
const KOOFR_ERROR_CODES: ErrorCodesByKind = {
  "no-answer": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  refused: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  "not-found": ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  "rate-limited": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  "error-status": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  "unreadable-answer": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
}

/**
 * oboku runs the WebDAV server of the `server` source itself, at an address
 * that the user never enters, so a failure of that server is oboku's own.
 */
const SERVER_SOURCE_ERROR_CODES: ErrorCodesByKind = {
  "no-answer": undefined,
  refused: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  "not-found": ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  "rate-limited": undefined,
  "error-status": undefined,
  "unreadable-answer": undefined,
}

const ACCOUNT_SOURCE_ERROR_CODES: ErrorCodesByKind = {
  "no-answer": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  refused: ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED,
  "not-found": ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  "rate-limited": ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED,
  "error-status": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  "unreadable-answer": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
}

const NO_ERROR_CODES: ErrorCodesByKind = {
  "no-answer": undefined,
  refused: undefined,
  "not-found": undefined,
  "rate-limited": undefined,
  "error-status": undefined,
  "unreadable-answer": undefined,
}

const SOURCE_ERROR_CODES: Record<SourceType, ErrorCodesByKind> = {
  webdav: CONNECTOR_ERROR_CODES,
  "synology-drive": CONNECTOR_ERROR_CODES,
  opds: CONNECTOR_ERROR_CODES,
  URI: WEB_ADDRESS_ERROR_CODES,
  koofr: KOOFR_ERROR_CODES,
  server: SERVER_SOURCE_ERROR_CODES,
  DRIVE: ACCOUNT_SOURCE_ERROR_CODES,
  dropbox: ACCOUNT_SOURCE_ERROR_CODES,
  "one-drive": ACCOUNT_SOURCE_ERROR_CODES,
  file: NO_ERROR_CODES,
}

const listErrorCodes = (tables: ErrorCodesByKind[]) => [
  ...new Set([
    ...tables
      .flatMap((codesByKind) => Object.values(codesByKind))
      .filter((code) => code !== undefined),
    ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED,
    ObokuErrorCode.ERROR_PROXIED_DOWNLOAD_SIZE_UNKNOWN,
  ]),
]

/** The codes that `throwSourceError` gives a failure of a source of one of `sourceTypes`. */
export const listSourceErrorCodes = (...sourceTypes: SourceType[]) =>
  listErrorCodes(
    sourceTypes.map((sourceType) => SOURCE_ERROR_CODES[sourceType]),
  )

/** The codes that `throwSourceError` gives a failure of any source. */
export const ANY_SOURCE_ERROR_CODES = listErrorCodes(
  Object.values(SOURCE_ERROR_CODES),
)

/**
 * Why a request to a source of type `sourceType` failed. An
 * `ObokuSharedError` keeps its code. An address that oboku refuses to
 * request, and a file whose size the source does not state, get their code.
 * A `RemoteRequestError` gets the code of its kind for the source type. Any
 * other error, such as a failed CouchDB read or a bug, has no code.
 */
export const toSourceErrorCode = (
  sourceType: SourceType,
  error: unknown,
): ObokuErrorCode | undefined => {
  if (error instanceof ObokuSharedError) return error.code

  if (error instanceof NonPublicAddressError) {
    return ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED
  }

  if (error instanceof FileSizeUnstatedError) {
    return ObokuErrorCode.ERROR_PROXIED_DOWNLOAD_SIZE_UNKNOWN
  }

  if (error instanceof RemoteRequestError) {
    return SOURCE_ERROR_CODES[sourceType][error.kind]
  }

  return undefined
}

/**
 * Throws an `ObokuSharedError` that says why a request to a source of type
 * `sourceType` failed. An error the source did not cause stays as it is.
 */
export const throwSourceError = (sourceType: SourceType) =>
  function throwWithSourceErrorCode(error: unknown): never {
    const sourceErrorCode = toSourceErrorCode(sourceType, error)
    const isSourceFailure = sourceErrorCode !== undefined

    if (!isSourceFailure) throw error

    throw new ObokuSharedError(sourceErrorCode, error)
  }

const toSourceRequest = <TArgs extends unknown[], TAnswer>(
  sourceType: SourceType,
  request: (...args: TArgs) => Promise<TAnswer>,
) =>
  async function requestSourceWithErrorCode(...args: TArgs) {
    try {
      return await request(...args)
    } catch (error) {
      return throwSourceError(sourceType)(error)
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
