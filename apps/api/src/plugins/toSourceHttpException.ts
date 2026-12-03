import {
  BadGatewayException,
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common"
import { ObokuErrorCode, type SourceType } from "@oboku/shared"
import { toObokuErrorBody } from "../http/obokuBadRequest.js"
import {
  toConnectorErrorCode,
  toSourceErrorCode,
  toWebAddressErrorCode,
} from "./toSourceErrorCode.js"

const toSourceFailureHttpException = (code: ObokuErrorCode) => {
  const body = toObokuErrorBody(code)

  switch (code) {
    case ObokuErrorCode.ERROR_CONNECTOR_NOT_CONFIGURED:
    case ObokuErrorCode.ERROR_PROVIDER_CONNECTION_CONNECTOR_NOT_FOUND:
    case ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED:
      return new BadRequestException(body)
    case ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND:
      return new NotFoundException(body)
    case ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED:
      return new ServiceUnavailableException(body)
    default:
      return new BadGatewayException(body)
  }
}

/** Throws what a route answers when the source of a link would not send its file. */
export const throwSourceHttpException = (
  sourceType: SourceType,
  error: unknown,
): never => {
  throw toSourceFailureHttpException(toSourceErrorCode(sourceType, error))
}

export const throwConnectorHttpException = (error: unknown): never => {
  throw toSourceFailureHttpException(toConnectorErrorCode(error))
}

export const throwWebAddressHttpException = (error: unknown): never => {
  throw toSourceFailureHttpException(toWebAddressErrorCode(error))
}
