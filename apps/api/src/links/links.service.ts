import { BadRequestException, Injectable } from "@nestjs/common"
import {
  isOpdsBookLinkData,
  type LinkDocTypeForSource,
  ObokuErrorCode,
  ObokuSharedError,
  type OpdsBookLinkData,
} from "@oboku/shared"
import type createNano from "nano"
import type { ConnectorCredentialsDto } from "../connectors/connector-credentials.dto.js"
import { CouchService } from "../couch/couch.service.js"
import { findOne } from "../couch/dbHelpers.js"
import { findConnector } from "../plugins/connectorHelpers.js"
import { resolveOpdsConnector } from "../plugins/opds/index.js"
import { streamOpdsFile } from "../plugins/opds/streamOpdsFile.js"
import { streamSynologyDriveFile } from "../plugins/synology-drive/streamSynologyDriveFile.js"
import { throwSourceError } from "../plugins/toSourceErrorCode.js"
import { streamUriFile } from "../plugins/uri/streamUriFile.js"
import { streamWebdavFile } from "../plugins/webdav/streamWebdavFile.js"
import type { ProxiedFile } from "../quotas/proxied-download-quota.service.js"

type UserDb = createNano.DocumentScope<unknown>

const requireConnectorPassword = (
  providerCredentials: ConnectorCredentialsDto | undefined,
) => {
  if (!providerCredentials) throw new BadRequestException()

  return providerCredentials.password
}

const streamWebdavLinkFile = async ({
  db,
  link,
  password,
}: {
  db: UserDb
  link: LinkDocTypeForSource<"webdav">
  password: string
}) => {
  const connector = await findConnector({
    db,
    connectorId: link.data.connectorId,
    type: "webdav",
  })

  return streamWebdavFile({
    connector,
    password,
    filePath: link.data.filePath,
  })
}

const streamSynologyDriveLinkFile = async ({
  db,
  link,
  password,
}: {
  db: UserDb
  link: LinkDocTypeForSource<"synology-drive">
  password: string
}) => {
  const connector = await findConnector({
    db,
    connectorId: link.data.connectorId,
    type: "synology-drive",
  })

  return streamSynologyDriveFile({
    connector,
    password,
    fileId: link.data.fileId,
  })
}

const streamOpdsLinkFile = async ({
  db,
  bookLinkData: { connectorId, acquisition },
  password,
}: {
  db: UserDb
  bookLinkData: OpdsBookLinkData
  password: string
}) => {
  const connector = await resolveOpdsConnector({ connectorId, password, db })

  return streamOpdsFile({ connector, acquisition })
}

@Injectable()
export class LinksService {
  constructor(private readonly couchService: CouchService) {}

  /**
   * Streams the file of a WebDAV or Synology Drive link, an OPDS book or a web
   * address in the library of the user `email` names, with the server's
   * headers that describe it. The stream fails past the size the server
   * states, which could be less than it sends.
   *
   * @throws a `BadRequestException` for a link of another type, an OPDS link
   * to a folder, or a WebDAV, Synology Drive or OPDS link without
   * `providerCredentials`.
   * @throws an `ObokuSharedError` with `ERROR_RESOURCE_NOT_FOUND` when the
   * library has no such link.
   * @throws an `ObokuSharedError` with the code `toSourceErrorCode` gives when
   * the user's settings hold no connector for the link, or when the request to
   * the server fails.
   */
  async streamLinkFile({
    email,
    linkId,
    providerCredentials,
  }: {
    email: string
    linkId: string
    providerCredentials: ConnectorCredentialsDto | undefined
  }): Promise<ProxiedFile> {
    const db = await this.couchService.createNanoInstanceForUser({ email })
    const link = await findOne("link", { selector: { _id: linkId } }, { db })

    if (!link) {
      throw new ObokuSharedError(ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND)
    }

    switch (link.type) {
      case "webdav":
        return streamWebdavLinkFile({
          db,
          link,
          password: requireConnectorPassword(providerCredentials),
        }).catch(throwSourceError(link.type))
      case "synology-drive":
        return streamSynologyDriveLinkFile({
          db,
          link,
          password: requireConnectorPassword(providerCredentials),
        }).catch(throwSourceError(link.type))
      case "opds":
        if (!isOpdsBookLinkData(link.data)) throw new BadRequestException()

        return streamOpdsLinkFile({
          db,
          bookLinkData: link.data,
          password: requireConnectorPassword(providerCredentials),
        }).catch(throwSourceError(link.type))
      case "URI":
        return streamUriFile(link.data).catch(throwSourceError(link.type))
      default:
        throw new BadRequestException()
    }
  }
}
