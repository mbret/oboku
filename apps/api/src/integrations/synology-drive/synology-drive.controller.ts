import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common"
import { ApiObokuErrors } from "../../openapi/api-oboku-errors.decorator.js"
import { OkResponseDto } from "../../openapi/ok-response.dto.js"
import { SIGN_IN_DEADLINE_MS } from "../plugins/connectorHelpers.js"
import { ConnectorLoginDto } from "../plugins/connector-login.dto.js"
import {
  listSignInErrorCodes,
  throwSignInError,
} from "../plugins/toSourceErrorCode.js"
import { signInSynologyDrive } from "./client.js"

@Controller("connectors/synology-drive")
export class SynologyDriveController {
  /**
   * Signs in to the NAS of a Synology Drive connector from the API, for a NAS
   * that refuses requests from the browser.
   */
  @Post("sign-in")
  @HttpCode(HttpStatus.OK)
  @ApiObokuErrors(...listSignInErrorCodes("synology-drive"))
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
    ).catch(throwSignInError("synology-drive"))

    return { ok: true }
  }
}
