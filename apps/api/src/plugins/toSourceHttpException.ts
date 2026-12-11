import {
  BadGatewayException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common"
import { ObokuErrorCode, type SourceType } from "@oboku/shared"
import {
  createObokuBadRequest,
  toObokuErrorBody,
} from "../http/obokuBadRequest.js"
import { toSourceErrorCode } from "./toSourceErrorCode.js"

const toSourceFailureHttpException = (code: ObokuErrorCode) => {
  switch (code) {
    case ObokuErrorCode.ERROR_CONNECTOR_NOT_CONFIGURED:
    case ObokuErrorCode.ERROR_PROVIDER_CONNECTION_CONNECTOR_NOT_FOUND:
    case ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED:
      return createObokuBadRequest(code)
    case ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND:
      return new NotFoundException(toObokuErrorBody(code))
    case ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED:
      return new ServiceUnavailableException(toObokuErrorBody(code))
    default:
      return new BadGatewayException(toObokuErrorBody(code))
  }
}

/**
 * Throws what a route answers when a request to a source of type `sourceType`
 * failed. An error the source did not cause stays as it is, so the route
 * answers 500.
 */
export const throwSourceHttpException = (sourceType: SourceType) =>
  function throwWithSourceHttpException(error: unknown): never {
    const sourceErrorCode = toSourceErrorCode(sourceType, error)
    const isSourceFailure = sourceErrorCode !== undefined

    if (!isSourceFailure) throw error

    throw toSourceFailureHttpException(sourceErrorCode)
  }
