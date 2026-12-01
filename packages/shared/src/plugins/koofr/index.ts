import { z } from "zod"
import type { BaseLibrarySyncDocType } from "../../db/docTypes"
import type { KoofrLocation } from "../../koofr"

export const PLUGIN_KOOFR_TYPE = "koofr"

/** A folder or file picked for a Koofr library sync. Its type is stored, so the form shows it with no Koofr request. */
export type KoofrLibrarySyncLocation = KoofrLocation & {
  type: "file" | "folder"
}

/** The directives that a Koofr library sync stores for one of its folders or files. */
export type KoofrLibrarySyncDirectives = KoofrLocation & {
  directives: ReadonlyArray<string>
}

/**
 * Koofr library sync config: a connector, and either `everything`, which
 * covers every place of the account, or the folders and files picked in
 * `items`. `directives` can set `root`, `ignore` or `no_collection` on its
 * items, besides the directives in their names.
 */
export type KoofrLibrarySyncDocType = Omit<
  BaseLibrarySyncDocType,
  "data_v2"
> & {
  type: "koofr"
  data_v2?: {
    connectorId?: string
    everything?: boolean
    items?: ReadonlyArray<KoofrLibrarySyncLocation>
    directives?: ReadonlyArray<KoofrLibrarySyncDirectives>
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
