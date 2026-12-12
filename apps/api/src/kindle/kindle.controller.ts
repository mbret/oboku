import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common"
import { ObokuErrorCode } from "@oboku/shared"
import { type AuthUser, WithAuthUser } from "../auth/auth.guard.js"
import { ApiObokuErrors } from "../openapi/api-oboku-errors.decorator.js"
import { FIND_CONNECTOR_ERROR_CODES } from "../integrations/plugins/connectorHelpers.js"
import { EmptyResponseDto } from "../openapi/empty-response.dto.js"
import { ANY_SOURCE_ERROR_CODES } from "../integrations/plugins/toSourceErrorCode.js"
import { SendBookToKindleDto } from "./kindle.dto.js"
import { KindleService } from "./kindle.service.js"

@Controller("kindle")
export class KindleController {
  constructor(private readonly kindleService: KindleService) {}

  /**
   * Emails the file of a book to the Send to Kindle address in the user's
   * settings. The API reads the file from the book's source, so its bytes
   * count towards the monthly proxied download quotas. The answer comes once
   * the SMTP server accepted the message.
   */
  @Post("send")
  @HttpCode(HttpStatus.OK)
  @ApiObokuErrors(
    ...ANY_SOURCE_ERROR_CODES,
    ObokuErrorCode.ERROR_SEND_TO_KINDLE_NOT_AVAILABLE,
    ObokuErrorCode.ERROR_SEND_TO_KINDLE_ADDRESS_INVALID,
    ObokuErrorCode.ERROR_SEND_TO_KINDLE_FILE_TYPE_NOT_ACCEPTED,
    ObokuErrorCode.ERROR_SEND_TO_KINDLE_FILE_TOO_LARGE,
    ObokuErrorCode.ERROR_SEND_TO_KINDLE_DAILY_LIMIT_REACHED,
    ObokuErrorCode.ERROR_SEND_TO_KINDLE_EMAIL_REFUSED,
    ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
    ObokuErrorCode.ERROR_PROXIED_DOWNLOAD_QUOTA_REACHED,
    ...FIND_CONNECTOR_ERROR_CODES,
  )
  async send(
    @Body() { bookId, providerCredentials }: SendBookToKindleDto,
    @WithAuthUser() user: AuthUser,
  ): Promise<EmptyResponseDto> {
    await this.kindleService.sendBook({ user, bookId, providerCredentials })

    return {}
  }
}
