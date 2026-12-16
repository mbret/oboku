import type { LinkDataForSource, SourceType } from "../db/docTypes"
import { toKoofrLooseLocationKey } from "../koofr"
import { isOpdsBookLinkData, type OpdsLinkData } from "../plugins/opds"
import type { DropboxLinkData } from "../plugins/dropbox"
import type { FileLinkData } from "../plugins/file"
import type { GoogleDriveLinkData } from "../plugins/google"
import type { KoofrLinkData } from "../plugins/koofr"
import type { OneDriveLinkData } from "../plugins/oneDrive"
import type { ServerLinkData } from "../plugins/server"
import type { SynologyDriveLinkData } from "../plugins/synologyDrive"
import type { SynologyFileStationLinkData } from "../plugins/synologyFileStation"
import type { UriLinkData } from "../plugins/uri"
import type { WebdavLinkData } from "../plugins/webdav"

/**
 * The link data fields that identify a folder or a file of a source, such as
 * `{ connectorId, filePath }` for WebDAV. The API finds the shelf of a folder
 * and the book file of a file by these fields, and a library sync stores
 * directives under them.
 */
export type ItemIdentity = Readonly<Record<string, string>>

type ItemIdentityFields = Readonly<Record<string, string | undefined>>

type ItemIdentityFieldsBySource = {
  [T in SourceType]: (linkData: LinkDataForSource<T>) => ItemIdentityFields
}

export const itemIdentityFields = {
  DRIVE: ({ fileId }: GoogleDriveLinkData) => ({ fileId }),
  dropbox: ({ fileId }: DropboxLinkData) => ({ fileId }),
  "one-drive": ({ driveId, fileId }: OneDriveLinkData) => ({ driveId, fileId }),
  webdav: ({ connectorId, filePath }: WebdavLinkData) => ({
    connectorId,
    filePath,
  }),
  server: ({ connectorId, filePath }: ServerLinkData) => ({
    connectorId,
    filePath,
  }),
  "synology-drive": ({ connectorId, fileId }: SynologyDriveLinkData) => ({
    connectorId,
    fileId,
  }),
  "synology-file-station": ({
    connectorId,
    filePath,
  }: SynologyFileStationLinkData) => ({ connectorId, filePath }),
  koofr: ({ connectorId, mountId, filePath }: KoofrLinkData) => ({
    connectorId,
    mountId,
    filePath,
  }),
  opds: (linkData: OpdsLinkData) =>
    isOpdsBookLinkData(linkData)
      ? { connectorId: linkData.connectorId, entryId: linkData.entryId }
      : { connectorId: linkData.connectorId, feedUrl: linkData.feedUrl },
  file: ({ filename }: FileLinkData) => ({ filename }),
  URI: ({ url }: UriLinkData) => ({ url }),
} satisfies ItemIdentityFieldsBySource

const itemIdentityFieldsBySource: ItemIdentityFieldsBySource =
  itemIdentityFields

const isComplete = (fields: ItemIdentityFields): fields is ItemIdentity =>
  Object.values(fields).every(Boolean)

/**
 * The identity of an item of `type`. `undefined` when one of its source's
 * identity fields is missing or empty, such as the connector of a connector
 * source: such an item matches nothing, as in the API's matching of shelves
 * and book files.
 */
export const toItemIdentity = <T extends SourceType>(
  type: T,
  linkData: LinkDataForSource<T>,
): ItemIdentity | undefined => {
  const fields = itemIdentityFieldsBySource[type](linkData)

  return isComplete(fields) ? fields : undefined
}

const byFieldName = ([a]: [string, string], [b]: [string, string]) =>
  a < b ? -1 : 1

/**
 * A key equal for two identities with the same fields and values, in any
 * order. Values compare as exact strings.
 */
export const toItemIdentityKey = (identity: ItemIdentity) =>
  JSON.stringify(Object.entries(identity).sort(byFieldName))

/** The key that still finds an item after a rename its source ignores, such as a change of case in a Koofr path. */
export const toLooseItemIdentityKey = (type: SourceType, key: string) =>
  type === "koofr" ? toKoofrLooseLocationKey(key) : key
