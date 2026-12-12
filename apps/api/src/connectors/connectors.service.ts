import { BadRequestException, Injectable } from "@nestjs/common"
import {
  isSynologyDriveBrowseNodeId,
  mapSynologyDriveItemToBrowseItem,
} from "@oboku/synology"
import type { FileStat } from "webdav"
import {
  browseSynologyDrive,
  getSynologyDriveItem,
  getSynologyDriveSession,
  type SynologyDriveRequestSession,
} from "../plugins/synology-drive/client.js"
import { listWebdavDirectory } from "../plugins/webdav/index.js"
import { throwSourceHttpException } from "../plugins/toSourceHttpException.js"
import type {
  GetSynologyDriveItemDto,
  ListSynologyDriveItemsDto,
  ListWebdavDirectoryDto,
  SignInSynologyDriveDto,
  SynologyDriveItemDto,
  SynologyDriveSignInResponseDto,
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

const toSynologyDriveRequestSession = ({
  url,
  sid,
  allowSelfSigned,
}: {
  url: string
  sid: string
  allowSelfSigned?: boolean
}): SynologyDriveRequestSession => ({
  auth: { baseUrl: url },
  sid,
  allowSelfSigned,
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
    }).catch(throwSourceHttpException("webdav"))

    return items.map(toWebdavDirectoryItem)
  }

  async signInSynologyDrive({
    url,
    username,
    providerCredentials,
    allowSelfSigned,
  }: SignInSynologyDriveDto): Promise<SynologyDriveSignInResponseDto> {
    const { sid } = await getSynologyDriveSession({
      connector: { url, username, allowSelfSigned },
      providerCredentials: { password: providerCredentials.password },
    }).catch(throwSourceHttpException("synology-drive"))

    return { sid }
  }

  async listSynologyDriveItems({
    nodeId,
    ...session
  }: ListSynologyDriveItemsDto): Promise<SynologyDriveItemDto[]> {
    const isNodeIdValid =
      nodeId === undefined || isSynologyDriveBrowseNodeId(nodeId)

    if (!isNodeIdValid) throw new BadRequestException()

    return browseSynologyDrive({
      nodeId,
      session: toSynologyDriveRequestSession(session),
    }).catch(throwSourceHttpException("synology-drive"))
  }

  async getSynologyDriveItem({
    fileId,
    ...session
  }: GetSynologyDriveItemDto): Promise<SynologyDriveItemDto> {
    const item = await getSynologyDriveItem({
      fileId,
      session: toSynologyDriveRequestSession(session),
    }).catch(throwSourceHttpException("synology-drive"))

    return mapSynologyDriveItemToBrowseItem(item)
  }
}
