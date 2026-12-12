import { Injectable } from "@nestjs/common"
import type { FileStat } from "webdav"
import { SIGN_IN_DEADLINE_MS } from "../integrations/plugins/connectorHelpers.js"
import { signInSynologyDrive } from "../integrations/synology-drive/client.js"
import { listWebdavDirectory } from "../integrations/webdav/index.js"
import {
  throwSignInError,
  throwSourceError,
} from "../integrations/plugins/toSourceErrorCode.js"
import type {
  ConnectorLoginDto,
  ListWebdavDirectoryDto,
  WebdavDirectoryItemDto,
} from "./connectors.dto.js"

const LIST_DIRECTORY_DEADLINE_MS = 30_000

const toWebdavDirectoryItem = (item: FileStat): WebdavDirectoryItemDto => ({
  filename: item.filename,
  basename: item.basename,
  type: item.type,
  mime: item.mime,
  etag: item.etag ?? undefined,
})

@Injectable()
export class ConnectorsService {
  async listWebdavDirectory({
    url,
    username,
    providerCredentials,
    allowSelfSigned,
    path,
  }: ListWebdavDirectoryDto): Promise<WebdavDirectoryItemDto[]> {
    const items = await listWebdavDirectory({
      url,
      username,
      password: providerCredentials.password,
      allowSelfSigned,
      path,
      signal: AbortSignal.timeout(LIST_DIRECTORY_DEADLINE_MS),
    }).catch(throwSourceError("webdav"))

    return items.map(toWebdavDirectoryItem)
  }

  async signInToSynologyDrive({
    url,
    username,
    providerCredentials,
    allowSelfSigned,
  }: ConnectorLoginDto) {
    await signInSynologyDrive(
      { baseUrl: url, username, password: providerCredentials.password },
      { allowSelfSigned, signal: AbortSignal.timeout(SIGN_IN_DEADLINE_MS) },
    ).catch(throwSignInError("synology-drive"))
  }
}
