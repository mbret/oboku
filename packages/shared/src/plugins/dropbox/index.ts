import { z } from "zod"
import type { BaseLibrarySyncDocType } from "../../db/docTypes"
import type { LocationsLibrarySyncData } from "../../librarySyncs/locationsLibrarySyncData"

export * from "./listDropboxFolder"

/**
 * Dropbox library sync config. Its picks are Dropbox file ids. Everything
 * covers every item at the top of the user's Dropbox.
 */
export type DropboxLibrarySyncDocType = Omit<
  BaseLibrarySyncDocType,
  "data_v2"
> & {
  type: "dropbox"
  data_v2?: LocationsLibrarySyncData<string>
}

export const dropboxApiCredentialsSchema = z.object({
  accessToken: z.string().min(1),
  accessTokenExpiresAt: z.string().min(1),
  clientId: z.string().min(1),
  codeVerifier: z.string().min(1),
  refreshToken: z.string().min(1).optional(),
})

export type DropboxApiCredentials = z.infer<typeof dropboxApiCredentialsSchema>

export type DropboxLinkData = {
  fileId: string
}

/**
 * Whether a Dropbox request failed because its path does not exist. Dropbox
 * answers it with 409 and names the error in the body's `error_summary`. The
 * Dropbox SDK puts the parsed body on the error's `error`, although its
 * typings give it the type of the body's own `error`.
 */
export const isDropboxPathNotFound = (error: unknown) => {
  if (typeof error !== "object" || error === null) return false

  const body = "error" in error ? error.error : undefined
  const errorSummary =
    typeof body === "object" && body !== null && "error_summary" in body
      ? body.error_summary
      : undefined

  return (
    "status" in error &&
    error.status === 409 &&
    typeof errorSummary === "string" &&
    errorSummary.startsWith("path/not_found")
  )
}
