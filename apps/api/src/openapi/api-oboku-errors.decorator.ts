import { applyDecorators, HttpStatus } from "@nestjs/common"
import {
  ApiBadRequestResponse,
  ApiExtraModels,
  ApiResponse,
  getSchemaPath,
} from "@nestjs/swagger"
import type { ObokuErrorCode } from "@oboku/shared"
import { toErrorCodeStatus } from "../http/obokuErrorFilter.js"
import {
  HttpErrorResponseDto,
  ObokuErrorResponseDto,
} from "./error-response.dto.js"

/**
 * Documents the answers of a route that throws `codes`: one answer for each
 * status of the codes. Its request validation also answers 400, with NestJS's
 * body.
 */
// Not `Api…Response`: the swagger plugin reads a decorator named so as the
// route's success response, and stops documenting the one it infers.
export const ApiObokuErrors = (...codes: ObokuErrorCode[]) => {
  const statusesOtherThanBadRequest = new Set(
    codes
      .map(toErrorCodeStatus)
      .filter((status) => status !== HttpStatus.BAD_REQUEST),
  )

  return applyDecorators(
    ApiExtraModels(ObokuErrorResponseDto, HttpErrorResponseDto),
    ApiBadRequestResponse({
      schema: {
        oneOf: [
          { $ref: getSchemaPath(ObokuErrorResponseDto) },
          { $ref: getSchemaPath(HttpErrorResponseDto) },
        ],
      },
    }),
    ...Array.from(
      statusesOtherThanBadRequest,
      function documentErrorStatus(status) {
        return ApiResponse({ status, type: ObokuErrorResponseDto })
      },
    ),
  )
}
