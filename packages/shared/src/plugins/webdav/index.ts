import { z } from "zod"
import type { BaseLibrarySyncDocType } from "../../db/docTypes"
import type { ConnectorLibrarySyncData } from "../../librarySyncs/connectorLibrarySyncData"

/** The WebDAV URL itself, as the WebDAV client names it. */
export const WEBDAV_ROOT_PATH = "/"

/**
 * WebDAV library sync config. Its picks are paths from the connector's URL,
 * as the WebDAV client names them, like `/Books/Dune.epub`. Everything covers
 * the connector's URL.
 */
export type WebDAVLibrarySyncDocType = Omit<
  BaseLibrarySyncDocType,
  "data_v2"
> & {
  type: "webdav"
  data_v2?: ConnectorLibrarySyncData<string>
}

export type WebdavConnectorDocType = {
  id: string
  url: string
  username: string
  passwordAsSecretId: string
  allowSelfSigned?: boolean
  /**
   * oboku's server lists the folders, tests the connection and downloads the
   * books, for a server that refuses requests from the browser (CORS).
   */
  proxyThroughServer?: boolean
  type: "webdav"
}

/**
 * `fileSize` and `fileModifiedAt` are the file's size and last-modified date
 * when the last sync saw it, which find the book of a file moved or renamed
 * since. They are not part of the book file's identity.
 */
export const webdavLinkDataSchema = z.object({
  connectorId: z.string().optional(),
  filePath: z.string(),
  etag: z.string().optional(),
  fileSize: z.number().optional(),
  fileModifiedAt: z.string().optional(),
})

/**
 * API credentials for WebDAV: only the secret (password). URL and username
 * come from the connector (settings), resolved by the API using link/data_v2 connectorId.
 */
export const webdavApiCredentialsSchema = z.object({
  password: z.string().min(1),
})

export type WebdavApiCredentials = z.infer<typeof webdavApiCredentialsSchema>
export type WebdavLinkData = z.infer<typeof webdavLinkDataSchema>
