import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common"
import type { FileStat } from "webdav"
import { ApiObokuErrors } from "../../openapi/api-oboku-errors.decorator.js"
import { CONNECTOR_READ_DEADLINE_MS } from "../plugins/connectorHelpers.js"
import {
  CONNECTOR_ERROR_CODES,
  listErrorCodes,
  throwWithErrorCode,
} from "../plugins/sourceErrorCodes.js"
import {
  ListWebdavDirectoryDto,
  type WebdavDirectoryItemDto,
  WebdavDirectoryResponseDto,
} from "./webdav-directory.dto.js"
import { listWebdavDirectory } from "./listWebdavDirectory.js"

const toWebdavDirectoryItem = (item: FileStat): WebdavDirectoryItemDto => ({
  filename: item.filename,
  basename: item.basename,
  type: item.type,
  mime: item.mime,
  etag: item.etag ?? undefined,
})

@Controller("connectors/webdav")
export class WebdavController {
  /**
   * The items of a folder on a WebDAV server, read by the API, for a server
   * that refuses requests from the browser.
   */
  @Post("directory")
  @HttpCode(HttpStatus.OK)
  @ApiObokuErrors(...listErrorCodes(CONNECTOR_ERROR_CODES))
  async listDirectory(
    @Body()
    {
      url,
      username,
      providerCredentials,
      allowSelfSigned,
      path,
    }: ListWebdavDirectoryDto,
  ): Promise<WebdavDirectoryResponseDto> {
    const items = await listWebdavDirectory({
      url,
      username,
      password: providerCredentials.password,
      allowSelfSigned,
      path,
      signal: AbortSignal.timeout(CONNECTOR_READ_DEADLINE_MS),
    }).catch(throwWithErrorCode(CONNECTOR_ERROR_CODES))

    return { items: items.map(toWebdavDirectoryItem) }
  }
}
