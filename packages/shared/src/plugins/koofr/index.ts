import { z } from "zod"
import type { BaseLibrarySyncDocType } from "../../db/docTypes"

export const PLUGIN_KOOFR_TYPE = "koofr"

/** Koofr library sync config: connector reference plus a directory of the account's primary place. */
export type KoofrLibrarySyncDocType = Omit<
  BaseLibrarySyncDocType,
  "data_v2"
> & {
  type: "koofr"
  data_v2?: { connectorId?: string; directory?: string }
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
