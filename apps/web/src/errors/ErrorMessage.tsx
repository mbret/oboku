import { ObokuErrorCode, ObokuSharedError } from "@oboku/shared"
import {
  isSynologyDriveSessionApiError,
  SynologyDriveApiError,
} from "@oboku/synology"
import {
  ERROR_LINK_INVALID_MESSAGE,
  ERROR_NO_LINK_MESSAGE,
  OfflineError,
  hasApiErrorCode,
  isApiError,
} from "./errors.shared"
import { HttpClientError } from "../http/httpClient.shared"
import { HttpClientNetworkError } from "../http/httpClient.web"
import { Alert } from "@mui/material"

export const ErrorAlert = ({ error }: { error: unknown }) => {
  const severity = error instanceof ObokuSharedError ? error.severity : "error"

  return (
    <Alert severity={severity === "user" ? "warning" : "error"}>
      {errorToMessage(error)}
    </Alert>
  )
}

const obokuErrorCodes: ReadonlySet<string> = new Set(
  Object.values(ObokuErrorCode),
)

const isObokuErrorCode = (value: unknown): value is ObokuErrorCode =>
  typeof value === "string" && obokuErrorCodes.has(value)

const ERROR_RESOURCE_NOT_REACHABLE_MESSAGE =
  "Resource is not reachable. Make sure it is accessible and allows external access (CORS)."

const fromObokuErrorCode = (error: ObokuErrorCode, sourceName?: string) => {
  switch (error) {
    case ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND:
      return "The file or folder does not seem to exist. Check it at its source, then try again."
    case ObokuErrorCode.ERROR_LINK_INVALID:
      return ERROR_LINK_INVALID_MESSAGE
    case ObokuErrorCode.ERROR_NO_LINK:
      return ERROR_NO_LINK_MESSAGE
    case ObokuErrorCode.ERROR_SIGNUP_LINK_INVALID:
      return "This sign up link is invalid or expired. Please request a new one."
    case ObokuErrorCode.ERROR_SIGNUP_LINK_MISSING_TOKEN:
      return "This sign up link is missing a token. Please request a new one."
    case ObokuErrorCode.ERROR_ACCOUNT_ALREADY_EXISTS:
      return "An account already exists for this email. Please sign in instead."
    case ObokuErrorCode.ERROR_MAGIC_LINK_INVALID:
      return "This magic link is invalid, expired, or no longer applicable to this account."
    case ObokuErrorCode.ERROR_MAGIC_LINK_MISSING_TOKEN:
      return "This magic link is missing a token. Please request a new one."
    case ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN:
      return `${sourceName ?? "The source"} did not answer oboku's server, or answered with an error. Try again later.`
    case ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED:
      return `We could not connect to ${sourceName ?? "the source"}. If the problem persists, try to reload the app.`
    case ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED:
      return `${sourceName ?? "Your source"} seems to have exceeded its allowed access limit.`
    case ObokuErrorCode.ERROR_DATASOURCE_NETWORK_UNREACHABLE:
      return "oboku's server could not be reached. Check that you are online, then try again."
    case ObokuErrorCode.ERROR_DATASOURCE_DOWNLOAD_DIFFERENT_DEVICE:
      return "You cannot download this book since it has been added on a different device. Please use your other device to read or synchronize your book from a cloud source."
    case ObokuErrorCode.ERROR_LIBRARY_SYNC_INTERNAL:
      return "oboku's server could not finish the sync. The source did not cause the problem. Try again later."
    case ObokuErrorCode.ERROR_CONNECTOR_NOT_CONFIGURED:
      return "No connector is configured. Please set one up first."
    case ObokuErrorCode.ERROR_KOREADER_SYNC_SERVER_UNAUTHORIZED:
      return "The sync server did not accept this username and password."
    case ObokuErrorCode.ERROR_KOREADER_SYNC_SERVER_UNREACHABLE:
      return "The sync server could not be reached, or did not answer like a KOReader sync server. Check the address."
    case ObokuErrorCode.ERROR_OPDS_SERVER_LIMIT_REACHED:
      return "You have reached the maximum number of OPDS servers this instance allows. Delete servers you no longer use to create a new one."
    case ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_CONFIGURED:
      return "This oboku server is not set up to connect this account. An admin can set it up in the admin panel."
    case ObokuErrorCode.ERROR_PROVIDER_CONNECTION_CODE_REFUSED:
      return "The sign-in was refused or has expired. Connect again."
    case ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NO_REFRESH_TOKEN:
      return "oboku already has access to this account, so it was not given a lasting one. Remove oboku from the third-party apps of your account, then connect again."
    case ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SCOPE_NOT_GRANTED:
      return "oboku needs every permission it asks for. Connect again and allow them all."
    case ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_FOUND:
      return "No account is connected."
    case ObokuErrorCode.ERROR_PROVIDER_CONNECTION_LOST:
      return "oboku's server lost its access to your account: you removed oboku from your account, or the access expired. Connect your account again."
    case ObokuErrorCode.ERROR_PROVIDER_CONNECTION_CONNECTOR_NOT_FOUND:
      return "This connector or its password has not reached oboku's server yet. Try again once your settings have synced."
    case ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED:
      return "The connector's server refused this username and password, or denied them access. Check the connector."
    case ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE:
      return "oboku's server could not reach the server, or the server answered with an error. Check the address. On oboku's cloud version, the server must be reachable from the internet."
    case ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED:
      return "The oboku server does not connect to this address: it is on a private network or belongs to the server itself. On a self-hosted instance, an admin can allow it."
    case ObokuErrorCode.ERROR_PROXIED_DOWNLOAD_SIZE_UNKNOWN:
      return "The server does not state the size of this file, so oboku's server cannot download it for you."
    case ObokuErrorCode.ERROR_PROXIED_DOWNLOAD_QUOTA_REACHED:
      return "This download would pass your monthly download quota, or the quota of all users. Downloads through oboku's server start again next month. Profile > Quotas shows your usage."
    case ObokuErrorCode.ERROR_SEND_TO_KINDLE_NOT_AVAILABLE:
      return "This oboku server is not set up to send emails, so it cannot send a book to a Kindle."
    case ObokuErrorCode.ERROR_SEND_TO_KINDLE_ADDRESS_INVALID:
      return "Save your Send to Kindle address first, in Integrations > Send to Kindle. It ends with @kindle.com."
    case ObokuErrorCode.ERROR_SEND_TO_KINDLE_FILE_TYPE_NOT_ACCEPTED:
      return "Amazon accepts EPUB, PDF and text files by email. This book is of another type, or oboku does not know its type."
    case ObokuErrorCode.ERROR_SEND_TO_KINDLE_FILE_TOO_LARGE:
      return "This book is too large to send by email. Integrations > Send to Kindle shows the limit."
    case ObokuErrorCode.ERROR_SEND_TO_KINDLE_DAILY_LIMIT_REACHED:
      return "You sent as many books as this oboku server allows in one day. Send again tomorrow."
    case ObokuErrorCode.ERROR_SEND_TO_KINDLE_EMAIL_REFUSED:
      return "The email server did not accept the book. Try again later."
    default:
      return `Something went wrong. Error code: ${error}`
  }
}

export const errorToMessage = (
  error: unknown,
  { sourceName }: { sourceName?: string } = {},
) => {
  if (error instanceof OfflineError) {
    return "You need to be online to proceed with this action"
  }

  if (error instanceof HttpClientError && error.response?.status === 401) {
    return "Invalid credentials"
  }

  if (error instanceof HttpClientNetworkError) {
    return ERROR_RESOURCE_NOT_REACHABLE_MESSAGE
  }

  if (hasApiErrorCode(error, ObokuErrorCode.ERROR_SIGNIN_NO_EMAIL)) {
    return "Please make your email address accessible with this provider"
  }

  if (hasApiErrorCode(error, ObokuErrorCode.ERROR_SIGNIN_EMAIL_NO_VERIFIED)) {
    return "Your local account needs email verification before password sign-in. Use the magic link below to verify this account once."
  }

  const apiErrorCode = isApiError(error)
    ? error.response.data.errors[0]?.code
    : undefined

  if (isObokuErrorCode(apiErrorCode)) {
    return fromObokuErrorCode(apiErrorCode, sourceName)
  }

  if (isObokuErrorCode(error)) {
    return fromObokuErrorCode(error, sourceName)
  }

  if (error instanceof ObokuSharedError) {
    return fromObokuErrorCode(error.code, sourceName)
  }

  if (isSynologyDriveSessionApiError(error)) {
    return "The Synology NAS refused the session, for example because the NAS restarted. Connect again."
  }

  if (error instanceof SynologyDriveApiError) {
    return error.apiErrorCode
      ? `Synology Drive answered with error code ${error.apiErrorCode}.`
      : "Synology Drive answered with an error."
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message
  }

  return "Something went wrong"
}
