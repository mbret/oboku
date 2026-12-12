import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common"
import { ApiBadGatewayResponse, ApiNotFoundResponse } from "@nestjs/swagger"
import { ApiObokuErrors } from "../openapi/api-oboku-errors.decorator.js"
import { ObokuErrorResponseDto } from "../openapi/error-response.dto.js"
import {
  GetSynologyDriveItemDto,
  ListSynologyDriveItemsDto,
  ListWebdavDirectoryDto,
  SignInSynologyDriveDto,
  SynologyDriveItemDto,
  SynologyDriveItemsResponseDto,
  SynologyDriveSignInResponseDto,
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
  @ApiObokuErrors()
  @ApiNotFoundResponse({ type: ObokuErrorResponseDto })
  @ApiBadGatewayResponse({ type: ObokuErrorResponseDto })
  async listWebdavDirectory(
    @Body() body: ListWebdavDirectoryDto,
  ): Promise<WebdavDirectoryResponseDto> {
    return { items: await this.connectorsService.listWebdavDirectory(body) }
  }

  /**
   * Signs the API in to a Synology NAS that refuses requests from the
   * browser. The other `connectors/synology-drive` routes take the session.
   */
  @Post("synology-drive/sign-in")
  @HttpCode(HttpStatus.OK)
  @ApiObokuErrors()
  @ApiBadGatewayResponse({ type: ObokuErrorResponseDto })
  async signInSynologyDrive(
    @Body() body: SignInSynologyDriveDto,
  ): Promise<SynologyDriveSignInResponseDto> {
    return this.connectorsService.signInSynologyDrive(body)
  }

  /** The items of a folder on a Synology NAS, read by the API. */
  @Post("synology-drive/items")
  @HttpCode(HttpStatus.OK)
  @ApiObokuErrors()
  @ApiNotFoundResponse({ type: ObokuErrorResponseDto })
  @ApiBadGatewayResponse({ type: ObokuErrorResponseDto })
  async listSynologyDriveItems(
    @Body() body: ListSynologyDriveItemsDto,
  ): Promise<SynologyDriveItemsResponseDto> {
    return { items: await this.connectorsService.listSynologyDriveItems(body) }
  }

  /** A file or folder on a Synology NAS, read by the API. */
  @Post("synology-drive/item")
  @HttpCode(HttpStatus.OK)
  @ApiObokuErrors()
  @ApiNotFoundResponse({ type: ObokuErrorResponseDto })
  @ApiBadGatewayResponse({ type: ObokuErrorResponseDto })
  async getSynologyDriveItem(
    @Body() body: GetSynologyDriveItemDto,
  ): Promise<SynologyDriveItemDto> {
    return this.connectorsService.getSynologyDriveItem(body)
  }
}
