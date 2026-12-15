import { z } from "zod"
import type { BaseLibrarySyncDocType } from "../../db/docTypes"

export const PLUGIN_SYNOLOGY_DRIVE_TYPE = "synology-drive"

/**
 * Synology Drive library sync config: a connector, and the file ids of the
 * folders and files picked in `items`. With `everything`, the sync covers
 * every item at the top of My Drive and every team folder, and ignores `items`.
 */
export type SynologyDriveLibrarySyncDocType = Omit<
  BaseLibrarySyncDocType,
  "data_v2"
> & {
  type: "synology-drive"
  data_v2?: {
    connectorId?: string
    everything?: boolean
    items?: ReadonlyArray<string>
  }
}

export type SynologyDriveConnectorDocType = {
  id: string
  type: "synology-drive"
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

export const synologyDriveApiCredentialsSchema = z.object({
  password: z.string().min(1),
  otpCode: z.string().min(1).optional(),
})

export type SynologyDriveApiCredentials = z.infer<
  typeof synologyDriveApiCredentialsSchema
>

export type SynologyDriveLinkData = {
  connectorId?: string
  fileId: string
}
