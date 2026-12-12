import { Injectable } from "@nestjs/common"
import type { FileStat } from "webdav"
import {
  throwConnectorError,
  throwSourceError,
} from "../plugins/toSourceErrorCode.js"
import { streamUriFile } from "../plugins/uri/streamUriFile.js"
import { listWebdavDirectory } from "../plugins/webdav/index.js"
import type { ProxiedFile } from "../quotas/proxied-download-quota.service.js"
import type {
  ListWebdavDirectoryDto,
  ProxyRequestDto,
  WebdavDirectoryItemDto,
} from "./connectors.dto.js"

const LIST_DIRECTORY_DEADLINE_MS = 30_000

const MAX_UNSTATED_ANSWER_BYTES = 5 * 1024 * 1024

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

  async requestThroughProxy(body: ProxyRequestDto): Promise<ProxiedFile> {
    return streamUriFile(body, MAX_UNSTATED_ANSWER_BYTES).catch(
      throwConnectorError,
    )
  }
}
