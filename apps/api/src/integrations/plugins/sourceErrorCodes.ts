import { ObokuErrorCode, ObokuSharedError } from "@oboku/shared"
import { NonPublicAddressError } from "../../http/publicAddress.js"
import {
  type RemoteRequestKind,
  RemoteRequestError,
} from "../../http/remoteRequestError.js"
import { FileSizeUnstatedError } from "./sourceFile.js"

export type ErrorCodesByKind = Record<
  RemoteRequestKind,
  ObokuErrorCode | undefined
>

/** The user entered the server's address, so a failure other than a refusal, a missing file or a deadline asks to check it. */
export const CONNECTOR_ERROR_CODES: ErrorCodesByKind = {
  "no-answer": ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  "timed-out": ObokuErrorCode.ERROR_DATASOURCE_TIMEOUT,
  refused: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  "not-found": ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  "rate-limited": ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  "error-status": ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  "unreadable-answer":
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
}

export const ACCOUNT_SOURCE_ERROR_CODES: ErrorCodesByKind = {
  "no-answer": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  "timed-out": ObokuErrorCode.ERROR_DATASOURCE_TIMEOUT,
  refused: ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED,
  "not-found": ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  "rate-limited": ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED,
  "error-status": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  "unreadable-answer": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
}

export const NO_ERROR_CODES: ErrorCodesByKind = {
  "no-answer": undefined,
  "timed-out": undefined,
  refused: undefined,
  "not-found": undefined,
  "rate-limited": undefined,
  "error-status": undefined,
  "unreadable-answer": undefined,
}

/** The code of each error that oboku raises about a request, whatever the source. */
const CODES_BY_ERROR_CLASS: ReadonlyArray<
  readonly [new (...args: never[]) => Error, ObokuErrorCode]
> = [
  [NonPublicAddressError, ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED],
  [FileSizeUnstatedError, ObokuErrorCode.ERROR_PROXIED_DOWNLOAD_SIZE_UNKNOWN],
]

/**
 * A sign-in asks for no book file, so a path that the server does not find is
 * a failure of the server or of its address, not a missing file. A server
 * that does not answer a sign-in in time can be out of reach, such as behind
 * a router that drops the request, so a deadline counts as no answer.
 */
export const toSignInErrorCodes = (
  codesByKind: ErrorCodesByKind,
): ErrorCodesByKind => ({
  ...codesByKind,
  "not-found": codesByKind["unreadable-answer"],
  "timed-out": codesByKind["no-answer"],
})

/**
 * The codes that `throwWithErrorCode` gives the failure of a request, with one
 * of `tables`. The code of an `ObokuSharedError` that the request throws
 * itself is not in the list.
 */
export const listErrorCodes = (...tables: ErrorCodesByKind[]) => [
  ...new Set([
    ...tables
      .flatMap((codesByKind) => Object.values(codesByKind))
      .filter((code) => code !== undefined),
    ...CODES_BY_ERROR_CLASS.map(([, code]) => code),
  ]),
]

/**
 * Why a request failed. An error that the source did not cause, such as a
 * failed CouchDB read or a bug, has no code.
 */
const toErrorCode = (
  codesByKind: ErrorCodesByKind,
  error: unknown,
): ObokuErrorCode | undefined => {
  if (error instanceof ObokuSharedError) return error.code

  const errorClassCode = CODES_BY_ERROR_CLASS.find(
    ([ErrorClass]) => error instanceof ErrorClass,
  )?.[1]

  if (errorClassCode !== undefined) return errorClassCode

  if (error instanceof RemoteRequestError) return codesByKind[error.kind]

  return undefined
}

/**
 * Throws an `ObokuSharedError` with the code that `toErrorCode` gives the
 * failure of a request. An error the source did not cause stays as it is.
 */
export const throwWithErrorCode = (codesByKind: ErrorCodesByKind) =>
  function throwWithSourceErrorCode(error: unknown): never {
    const sourceErrorCode = toErrorCode(codesByKind, error)
    const isSourceFailure = sourceErrorCode !== undefined

    if (!isSourceFailure) throw error

    throw new ObokuSharedError(sourceErrorCode, error)
  }
