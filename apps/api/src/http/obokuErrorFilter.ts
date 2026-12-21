import {
  type ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common"
import { BaseExceptionFilter } from "@nestjs/core"
import { ObokuErrorCode, ObokuSharedError } from "@oboku/shared"
import type { ObokuErrorResponseDto } from "../openapi/error-response.dto.js"
import { toStackWithCauses } from "./stackWithCauses.js"

/** The body of an answer that carries one of oboku's error codes. */
export const toObokuErrorBody = (
  code: ObokuErrorCode,
): ObokuErrorResponseDto => ({
  errors: [{ code }],
})

/**
 * The codes of a password or an access that a server refuses get 400: the
 * user can fix it. They never get 401, on which the web app refreshes the
 * session. The codes of a server that fails or does not answer get 502, and
 * the code of a server that answers too late gets 504.
 */
const ERROR_CODE_STATUSES: Record<ObokuErrorCode, HttpStatus> = {
  [ObokuErrorCode.UNKNOWN]: HttpStatus.INTERNAL_SERVER_ERROR,
  [ObokuErrorCode.BAD_USER_INPUT]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_SIGNIN_NO_EMAIL]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_SIGNIN_EMAIL_NO_VERIFIED]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_SIGNUP_LINK_INVALID]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_SIGNUP_LINK_MISSING_TOKEN]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_ACCOUNT_ALREADY_EXISTS]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_MAGIC_LINK_INVALID]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_MAGIC_LINK_MISSING_TOKEN]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_AUTH_EMAIL_NOT_SENT]: HttpStatus.INTERNAL_SERVER_ERROR,
  [ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN]: HttpStatus.BAD_GATEWAY,
  [ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED]:
    HttpStatus.SERVICE_UNAVAILABLE,
  [ObokuErrorCode.ERROR_DATASOURCE_NETWORK_UNREACHABLE]: HttpStatus.BAD_GATEWAY,
  [ObokuErrorCode.ERROR_DATASOURCE_DOWNLOAD_DIFFERENT_DEVICE]:
    HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_LIBRARY_SYNC_INTERNAL]:
    HttpStatus.INTERNAL_SERVER_ERROR,
  [ObokuErrorCode.ERROR_DATASOURCE_TIMEOUT]: HttpStatus.GATEWAY_TIMEOUT,
  [ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND]: HttpStatus.NOT_FOUND,
  [ObokuErrorCode.ERROR_LINK_INVALID]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_NO_LINK]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_CONNECTOR_NOT_CONFIGURED]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_KOREADER_SYNC_SERVER_UNAUTHORIZED]:
    HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_KOREADER_SYNC_SERVER_UNREACHABLE]:
    HttpStatus.BAD_GATEWAY,
  [ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_OPDS_SERVER_LIMIT_REACHED]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_CONFIGURED]:
    HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_PROVIDER_CONNECTION_CODE_REFUSED]:
    HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NO_REFRESH_TOKEN]:
    HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SCOPE_NOT_GRANTED]:
    HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_FOUND]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_PROVIDER_CONNECTION_LOST]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_PROVIDER_CONNECTION_CONNECTOR_NOT_FOUND]:
    HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED]:
    HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE]:
    HttpStatus.BAD_GATEWAY,
  [ObokuErrorCode.ERROR_PROXIED_DOWNLOAD_QUOTA_REACHED]:
    HttpStatus.TOO_MANY_REQUESTS,
  [ObokuErrorCode.ERROR_PROXIED_DOWNLOAD_SIZE_UNKNOWN]: HttpStatus.BAD_GATEWAY,
  [ObokuErrorCode.ERROR_SEND_TO_KINDLE_NOT_AVAILABLE]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_SEND_TO_KINDLE_ADDRESS_INVALID]: HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_SEND_TO_KINDLE_FILE_TYPE_NOT_ACCEPTED]:
    HttpStatus.BAD_REQUEST,
  [ObokuErrorCode.ERROR_SEND_TO_KINDLE_FILE_TOO_LARGE]:
    HttpStatus.PAYLOAD_TOO_LARGE,
  [ObokuErrorCode.ERROR_SEND_TO_KINDLE_DAILY_LIMIT_REACHED]:
    HttpStatus.TOO_MANY_REQUESTS,
  [ObokuErrorCode.ERROR_SEND_TO_KINDLE_EMAIL_REFUSED]: HttpStatus.BAD_GATEWAY,
}

export const toErrorCodeStatus = (code: ObokuErrorCode) =>
  ERROR_CODE_STATUSES[code]

@Catch(ObokuSharedError)
export class ObokuErrorFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(ObokuErrorFilter.name)

  override catch(error: ObokuSharedError, host: ArgumentsHost) {
    const status = toErrorCodeStatus(error.code)
    const isServerFailure = status >= HttpStatus.INTERNAL_SERVER_ERROR

    if (isServerFailure) {
      this.logger.error(`${status} ${error.code}`, toStackWithCauses(error))
    }

    super.catch(new HttpException(toObokuErrorBody(error.code), status), host)
  }
}
