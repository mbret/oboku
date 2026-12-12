import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common"
import { ApiObokuErrors } from "../openapi/api-oboku-errors.decorator.js"
import { OkResponseDto } from "../openapi/ok-response.dto.js"
import {
  listSignInErrorCodes,
  listSourceErrorCodes,
} from "../integrations/plugins/toSourceErrorCode.js"
import {
  ConnectorLoginDto,
  ListWebdavDirectoryDto,
  WebdavDirectoryResponseDto,
} from "./connectors.dto.js"
import { ConnectorsService } from "./connectors.service.js"

@Controller("connectors")
export class ConnectorsController {
  constructor(private readonly connectorsService: ConnectorsService) {}

  /**
   * The items of a folder on a WebDAV server, read by the API, for a server
   * that refuses requests from the browser.
   */
  @Post("webdav/directory")
  @HttpCode(HttpStatus.OK)
  @ApiObokuErrors(...listSourceErrorCodes("webdav"))
  async listWebdavDirectory(
    @Body() body: ListWebdavDirectoryDto,
  ): Promise<WebdavDirectoryResponseDto> {
    return { items: await this.connectorsService.listWebdavDirectory(body) }
  }

  /**
   * Signs in to the NAS of a Synology Drive connector from the API, for a NAS
   * that refuses requests from the browser.
   */
  @Post("synology-drive/sign-in")
  @HttpCode(HttpStatus.OK)
  @ApiObokuErrors(...listSignInErrorCodes("synology-drive"))
  async signInToSynologyDrive(
    @Body() body: ConnectorLoginDto,
  ): Promise<OkResponseDto> {
    await this.connectorsService.signInToSynologyDrive(body)

    return { ok: true }
  }
}
