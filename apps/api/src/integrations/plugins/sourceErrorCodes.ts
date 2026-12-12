import { ObokuErrorCode } from "@oboku/shared"
import type { RemoteRequestKind } from "../../http/remoteRequestError.js"

export type ErrorCodesByKind = Record<
  RemoteRequestKind,
  ObokuErrorCode | undefined
>

/** The user entered the server's address, so a failure other than a refusal or a missing file asks to check it. */
export const CONNECTOR_ERROR_CODES: ErrorCodesByKind = {
  "no-answer": ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  refused: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  "not-found": ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  "rate-limited": ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  "error-status": ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  "unreadable-answer":
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
}

export const ACCOUNT_SOURCE_ERROR_CODES: ErrorCodesByKind = {
  "no-answer": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  refused: ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED,
  "not-found": ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  "rate-limited": ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED,
  "error-status": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  "unreadable-answer": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
}

export const NO_ERROR_CODES: ErrorCodesByKind = {
  "no-answer": undefined,
  refused: undefined,
  "not-found": undefined,
  "rate-limited": undefined,
  "error-status": undefined,
  "unreadable-answer": undefined,
}
