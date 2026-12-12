import { Injectable } from "@nestjs/common"
import type { FileStat } from "webdav"
import { UNCOMPRESSED_ANSWER_HEADERS } from "../http/userAddressRequest.js"
import { toAnswerFile } from "../plugins/sourceFile.js"
import {
  throwConnectorError,
  throwSourceError,
} from "../plugins/toSourceErrorCode.js"
import { getFromWebAddress } from "../plugins/uri/client.js"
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

  /**
   * The answer of a GET to `url`, with the server's headers that describe it.
   * It fails past the length the answer states, or past
   * `MAX_UNSTATED_ANSWER_BYTES` when the answer states none.
   *
   * @throws an `ObokuSharedError` that says why the request failed.
   */
  async requestThroughProxy({
    url,
    allowSelfSigned,
  }: ProxyRequestDto): Promise<ProxiedFile> {
    return getFromWebAddress({
      url,
      allowSelfSigned,
      headers: UNCOMPRESSED_ANSWER_HEADERS,
    })
      .then(function limitToStatedSize({ stream, headers }) {
        return toAnswerFile({
          stream,
          headers,
          statedSize: MAX_UNSTATED_ANSWER_BYTES,
        })
      })
      .catch(throwConnectorError)
  }
}
