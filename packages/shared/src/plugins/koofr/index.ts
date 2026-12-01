import { z } from "zod"
import type { BaseLibrarySyncDocType } from "../../db/docTypes"
import type { KoofrLocation } from "../../koofr"

export const PLUGIN_KOOFR_TYPE = "koofr"

/**
 * Koofr library sync config: a connector, and either `everything`, which
 * covers every place of the account, or the folders and files picked in
 * `items`. A pick keeps its type, so the form shows it without asking Koofr.
 */
export type KoofrLibrarySyncDocType = Omit<
  BaseLibrarySyncDocType,
  "data_v2"
> & {
  type: "koofr"
  data_v2?: {
    connectorId?: string
    everything?: boolean
    items?: ReadonlyArray<KoofrLocation & { type: "file" | "folder" }>
  }
}

/** `username` is the email of the Koofr account and the password secret holds one of its app passwords. */
export type KoofrConnectorDocType = {
  id: string
  type: "koofr"
  username: string
  passwordAsSecretId: string
}

/** Koofr has no stable file id: a file is a path inside a place (`mountId`). */
export const koofrLinkDataSchema = z.object({
  connectorId: z.string().optional(),
  mountId: z.string(),
  filePath: z.string(),
})

export type KoofrLinkData = z.infer<typeof koofrLinkDataSchema>

export const koofrApiCredentialsSchema = z.object({
  password: z.string().min(1),
})

export type KoofrApiCredentials = z.infer<typeof koofrApiCredentialsSchema>
