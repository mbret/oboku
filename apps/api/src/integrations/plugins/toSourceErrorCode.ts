import {
  ObokuErrorCode,
  ObokuSharedError,
  type SettingsConnectorType,
  type SourceType,
} from "@oboku/shared"
import { NonPublicAddressError } from "../../http/publicAddress.js"
import { RemoteRequestError } from "../../http/remoteRequestError.js"
import { plugins } from "./plugins.js"
import { FileSizeUnstatedError } from "./sourceFile.js"
import type { ErrorCodesByKind } from "./sourceErrorCodes.js"
import type { SourcePlugin } from "./types.js"

/** The code of each error that oboku raises about a request, whatever the source. */
const CODES_BY_ERROR_CLASS: ReadonlyArray<
  readonly [new (...args: never[]) => Error, ObokuErrorCode]
> = [
  [NonPublicAddressError, ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED],
  [FileSizeUnstatedError, ObokuErrorCode.ERROR_PROXIED_DOWNLOAD_SIZE_UNKNOWN],
]

/**
 * A sign-in asks for no book file, so a path that the server does not find is
 * a failure of the server or of its address, not a missing file.
 */
const toSignInErrorCodes = (
  codesByKind: ErrorCodesByKind,
): ErrorCodesByKind => ({
  ...codesByKind,
  "not-found": codesByKind["unreadable-answer"],
})

const listErrorCodes = (tables: ErrorCodesByKind[]) => [
  ...new Set([
    ...tables
      .flatMap((codesByKind) => Object.values(codesByKind))
      .filter((code) => code !== undefined),
    ...CODES_BY_ERROR_CLASS.map(([, code]) => code),
  ]),
]

/**
 * The codes that `throwSourceError` gives the failure of a request to a
 * source of one of `sourceTypes`. A code that a plugin throws itself, such as
 * `findConnector`'s, is not in the list.
 */
export const listSourceErrorCodes = (...sourceTypes: SourceType[]) =>
  listErrorCodes(
    sourceTypes.map((sourceType) => plugins[sourceType].errorCodes),
  )

export const ANY_SOURCE_ERROR_CODES = listErrorCodes(
  Object.values(plugins).map((plugin) => plugin.errorCodes),
)

/** The codes that `throwSignInError` gives the failure of a sign-in to a connector of one of `connectorTypes`. */
export const listSignInErrorCodes = (
  ...connectorTypes: SettingsConnectorType[]
) =>
  listErrorCodes(
    connectorTypes.map((connectorType) =>
      toSignInErrorCodes(plugins[connectorType].errorCodes),
    ),
  )

const toErrorCode = (codesByKind: ErrorCodesByKind, error: unknown) => {
  if (error instanceof ObokuSharedError) return error.code

  const errorClassCode = CODES_BY_ERROR_CLASS.find(
    ([ErrorClass]) => error instanceof ErrorClass,
  )?.[1]

  if (errorClassCode !== undefined) return errorClassCode

  if (error instanceof RemoteRequestError) return codesByKind[error.kind]

  return undefined
}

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
): ObokuErrorCode | undefined =>
  toErrorCode(plugins[sourceType].errorCodes, error)

const throwWithErrorCode = (
  toCode: (error: unknown) => ObokuErrorCode | undefined,
) =>
  function throwWithSourceErrorCode(error: unknown): never {
    const sourceErrorCode = toCode(error)
    const isSourceFailure = sourceErrorCode !== undefined

    if (!isSourceFailure) throw error

    throw new ObokuSharedError(sourceErrorCode, error)
  }

/**
 * Throws an `ObokuSharedError` that says why a request to a source of type
 * `sourceType` failed. An error the source did not cause stays as it is.
 */
export const throwSourceError = (sourceType: SourceType) =>
  throwWithErrorCode(function toCodeOfSourceFailure(error) {
    return toSourceErrorCode(sourceType, error)
  })

/** `throwSourceError`, for a sign-in to a connector of type `connectorType`. */
export const throwSignInError = (connectorType: SettingsConnectorType) => {
  const signInErrorCodes = toSignInErrorCodes(plugins[connectorType].errorCodes)

  return throwWithErrorCode(function toCodeOfSignInFailure(error) {
    return toErrorCode(signInErrorCodes, error)
  })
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
 * not cause stays as it is. `toLinkIdentity` and `toShelfIdentity` request
 * nothing from the source, so they stay as they are. Every member of
 * `SourcePlugin` is listed, so a new required member does not compile until
 * it is listed.
 */
export const withSourceErrorCodes = <T extends SourceType>(
  sourceType: T,
  plugin: SourcePlugin<T>,
): SourcePlugin<T> => ({
  type: plugin.type,
  errorCodes: plugin.errorCodes,
  toLinkIdentity: plugin.toLinkIdentity,
  toShelfIdentity: plugin.toShelfIdentity,
  getFolderMetadata: toSourceRequest(sourceType, plugin.getFolderMetadata),
  getFileMetadata: toSourceRequest(sourceType, plugin.getFileMetadata),
  download: toSourceRequest(sourceType, plugin.download),
  sync: toSourceRequest(sourceType, plugin.sync),
  findMovedLinks: toSourceRequest(sourceType, plugin.findMovedLinks),
  streamProxiedFile:
    plugin.streamProxiedFile &&
    toSourceRequest(sourceType, plugin.streamProxiedFile),
})
