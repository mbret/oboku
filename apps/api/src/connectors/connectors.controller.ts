import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Res,
  StreamableFile,
} from "@nestjs/common"
import {
  ApiBadGatewayResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTooManyRequestsResponse,
} from "@nestjs/swagger"
import type { Response } from "express"
import { type AuthUser, WithAuthUser } from "../auth/auth.guard.js"
import { ApiObokuErrors } from "../openapi/api-oboku-errors.decorator.js"
import { ObokuErrorResponseDto } from "../openapi/error-response.dto.js"
import { ProxiedDownloadQuotaService } from "../quotas/proxied-download-quota.service.js"
import {
  ListWebdavDirectoryDto,
  ProxyRequestDto,
  WebdavDirectoryResponseDto,
} from "./connectors.dto.js"
import { ConnectorsService } from "./connectors.service.js"

@Controller("connectors")
export class ConnectorsController {
  constructor(
    private readonly connectorsService: ConnectorsService,
    private readonly proxiedDownloadQuotaService: ProxiedDownloadQuotaService,
  ) {}

  /**
   * The items of a folder on a WebDAV server, read by the API, for a server
   * that refuses requests from the browser.
   */
  @Post("webdav/directory")
  @HttpCode(HttpStatus.OK)
  @ApiObokuErrors()
  @ApiNotFoundResponse({ type: ObokuErrorResponseDto })
  @ApiBadGatewayResponse({ type: ObokuErrorResponseDto })
  async listWebdavDirectory(
    @Body() body: ListWebdavDirectoryDto,
  ): Promise<WebdavDirectoryResponseDto> {
    return { items: await this.connectorsService.listWebdavDirectory(body) }
  }

  /**
   * Sends a GET to `url` and answers with the server's answer, for a server
   * that refuses requests from the browser.
   * It counts towards the monthly proxied download quotas, and answers 429
   * until the next month once it would pass one.
   */
  @Post("proxy")
  @HttpCode(HttpStatus.OK)
  @ApiProduces("application/octet-stream")
  @ApiOkResponse({ schema: { type: "string", format: "binary" } })
  @ApiObokuErrors()
  @ApiNotFoundResponse({ type: ObokuErrorResponseDto })
  @ApiBadGatewayResponse({ type: ObokuErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ObokuErrorResponseDto })
  async proxy(
    @Body() body: ProxyRequestDto,
    @WithAuthUser() user: AuthUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const answer = await this.connectorsService.requestThroughProxy(body)

    return this.proxiedDownloadQuotaService.deliver({
      userId: user.userId,
      file: answer,
      isBodySent: true,
      response,
    })
  }
}
