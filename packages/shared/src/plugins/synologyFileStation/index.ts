import { z } from "zod"
import type { BaseLibrarySyncDocType } from "../../db/docTypes"
import type { ConnectorLibrarySyncData } from "../../librarySyncs/connectorLibrarySyncData"

export const PLUGIN_SYNOLOGY_FILE_STATION_TYPE = "synology-file-station"

/**
 * Synology File Station library sync config. Its picks are paths. Everything
 * covers every shared folder that the account sees.
 */
export type SynologyFileStationLibrarySyncDocType = Omit<
  BaseLibrarySyncDocType,
  "data_v2"
> & {
  type: "synology-file-station"
  data_v2?: ConnectorLibrarySyncData<string>
}

export type SynologyFileStationConnectorDocType = {
  id: string
  type: "synology-file-station"
  url: string
  username: string
  passwordAsSecretId: string
  allowSelfSigned?: boolean
  /**
   * oboku's server reads the NAS for the app (connection test, folder lists
   * and downloads), for a NAS that refuses requests from the browser (CORS).
   */
  proxyThroughServer?: boolean
}

export const synologyFileStationApiCredentialsSchema = z.object({
  password: z.string().min(1),
})

export type SynologyFileStationApiCredentials = z.infer<
  typeof synologyFileStationApiCredentialsSchema
>

/**
 * File Station gives a file no id, so its path from its shared folder, like
 * `/books/Dune.epub`, identifies it. `fileSize` and `fileModifiedAt` are the
 * file's size and last-modified date when the last sync saw it, which find
 * the book of a file moved or renamed since. They are not part of the book
 * file's identity.
 */
export type SynologyFileStationLinkData = {
  connectorId?: string
  filePath: string
  fileSize?: number
  fileModifiedAt?: string
}
