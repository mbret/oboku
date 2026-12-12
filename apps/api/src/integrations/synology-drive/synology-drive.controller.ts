import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common"
import { ApiObokuErrors } from "../../openapi/api-oboku-errors.decorator.js"
import { OkResponseDto } from "../../openapi/ok-response.dto.js"
import { SIGN_IN_DEADLINE_MS } from "../plugins/connectorHelpers.js"
import { ConnectorLoginDto } from "../plugins/connector-login.dto.js"
import {
  CONNECTOR_ERROR_CODES,
  listErrorCodes,
  throwWithErrorCode,
  toSignInErrorCodes,
} from "../plugins/sourceErrorCodes.js"
import { signInSynologyDrive } from "./client.js"

const SIGN_IN_ERROR_CODES = toSignInErrorCodes(CONNECTOR_ERROR_CODES)

@Controller("connectors/synology-drive")
export class SynologyDriveController {
  /**
   * Signs in to the NAS of a Synology Drive connector from the API, for a NAS
   * that refuses requests from the browser.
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
  ): Promise<OkResponseDto> {
    await signInSynologyDrive(
      { baseUrl: url, username, password: providerCredentials.password },
      { allowSelfSigned, signal: AbortSignal.timeout(SIGN_IN_DEADLINE_MS) },
    ).catch(throwWithErrorCode(SIGN_IN_ERROR_CODES))

    return { ok: true }
  }
}
