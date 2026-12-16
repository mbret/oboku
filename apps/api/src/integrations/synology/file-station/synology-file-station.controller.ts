import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Res,
  StreamableFile,
} from "@nestjs/common"
import { ApiOkResponse, ApiProduces } from "@nestjs/swagger"
import { ObokuErrorCode } from "@oboku/shared"
import type { Response } from "express"
import { type AuthUser, WithAuthUser } from "../../../auth/auth.guard.js"
import { ApiObokuErrors } from "../../../openapi/api-oboku-errors.decorator.js"
import { ProxiedDownloadQuotaService } from "../../../quotas/proxied-download-quota.service.js"
import {
  CONNECTOR_READ_DEADLINE_MS,
  SIGN_IN_DEADLINE_MS,
} from "../../plugins/connectorHelpers.js"
import { ConnectorLoginDto } from "../../plugins/connector-login.dto.js"
import {
  CONNECTOR_ERROR_CODES,
  listErrorCodes,
  throwWithErrorCode,
  toSignInErrorCodes,
} from "../../plugins/sourceErrorCodes.js"
import { toSynologyRequestSession } from "../common/dsmRequests.js"
import { SynologySignInResponseDto } from "../common/synology.dto.js"
import {
  getSynologyFileStationBrowseItem,
  listSynologyFileStationBrowseItems,
  signInSynologyFileStation,
} from "./client.js"
import { streamSynologyFileStationFile } from "./streamSynologyFileStationFile.js"
import {
  ListSynologyFileStationFilesDto,
  SynologyFileStationBrowseItemDto,
  SynologyFileStationFileDto,
  SynologyFileStationFilesResponseDto,
} from "./synology-file-station.dto.js"

const SIGN_IN_ERROR_CODES = toSignInErrorCodes(CONNECTOR_ERROR_CODES)

/**
 * Reads a NAS through File Station for the app when its connector uses
 * oboku's server as a proxy. The app signs in with `sign-in`, keeps the
 * session, and sends its `sid` to the other routes, which reach the NAS from
 * the API.
 */
@Controller("connectors/synology-file-station")
export class SynologyFileStationController {
  constructor(
    private readonly proxiedDownloadQuotaService: ProxiedDownloadQuotaService,
  ) {}

  /**
   * Signs in to the NAS of a File Station connector from the API. DSM can tie
   * a session to the address that signed in, so the session works only
   * through the routes of this controller.
   */
  @Post("sign-in")
  @HttpCode(HttpStatus.OK)
  @ApiObokuErrors(...listErrorCodes(SIGN_IN_ERROR_CODES))
  async signIn(
    @Body() {
      url,
      username,
      providerCredentials,
      allowSelfSigned,
    }: ConnectorLoginDto,
  ): Promise<SynologySignInResponseDto> {
    const { sid } = await signInSynologyFileStation(
      { baseUrl: url, username, password: providerCredentials.password },
      { allowSelfSigned, signal: AbortSignal.timeout(SIGN_IN_DEADLINE_MS) },
    ).catch(throwWithErrorCode(SIGN_IN_ERROR_CODES))

    return { sid }
  }

  /**
   * The items of a folder on the NAS. Without `folderPath`, the items are the
   * shared folders that the account can read.
   */
  @Post("files/list")
  @HttpCode(HttpStatus.OK)
  @ApiObokuErrors(...listErrorCodes(CONNECTOR_ERROR_CODES))
  async listFiles(
    @Body() { folderPath, ...session }: ListSynologyFileStationFilesDto,
  ): Promise<SynologyFileStationFilesResponseDto> {
    const items = await listSynologyFileStationBrowseItems({
      folderPath,
      session: toSynologyRequestSession(session),
      signal: AbortSignal.timeout(CONNECTOR_READ_DEADLINE_MS),
    }).catch(throwWithErrorCode(CONNECTOR_ERROR_CODES))

    return { items }
  }

  /** One file or folder on the NAS. */
  @Post("files/get")
  @HttpCode(HttpStatus.OK)
  @ApiObokuErrors(...listErrorCodes(CONNECTOR_ERROR_CODES))
  async getFile(
    @Body() { path, ...session }: SynologyFileStationFileDto,
  ): Promise<SynologyFileStationBrowseItemDto> {
    return getSynologyFileStationBrowseItem({
      path,
      session: toSynologyRequestSession(session),
      signal: AbortSignal.timeout(CONNECTOR_READ_DEADLINE_MS),
    }).catch(throwWithErrorCode(CONNECTOR_ERROR_CODES))
  }

  /**
   * One file of the NAS. It counts towards the monthly proxied download
   * quotas, and answers 429 until the next month once it would pass one.
   */
  @Post("files/download")
  @HttpCode(HttpStatus.OK)
  @ApiProduces("application/octet-stream")
  @ApiOkResponse({ schema: { type: "string", format: "binary" } })
  @ApiObokuErrors(
    ...listErrorCodes(CONNECTOR_ERROR_CODES),
    ObokuErrorCode.ERROR_PROXIED_DOWNLOAD_QUOTA_REACHED,
  )
  async downloadFile(
    @Body() { path, ...session }: SynologyFileStationFileDto,
    @WithAuthUser() user: AuthUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await streamSynologyFileStationFile({
      path,
      session: toSynologyRequestSession(session),
    }).catch(throwWithErrorCode(CONNECTOR_ERROR_CODES))

    return this.proxiedDownloadQuotaService.deliver({
      userId: user.userId,
      file,
      isBodySent: true,
      response,
    })
  }
}
