import type {
  SettingsConnectorDocType,
  SettingsConnectorType,
} from "@oboku/shared"
import { queryOptions, skipToken } from "@tanstack/react-query"
import type { SynologyConnectorSession } from "./client"

export type SynologyConnectorType = Extract<
  SettingsConnectorType,
  "synology-drive" | "synology-file-station"
>

export type SynologyConnectorDocType = Extract<
  SettingsConnectorDocType,
  { type: SynologyConnectorType }
>

// DSM does not tell the browser how long a session lasts, so oboku signs in
// again after this time.
const SYNOLOGY_SESSION_MAX_AGE_MS = 15 * 60 * 1000

/**
 * The session that oboku keeps for `connector`. The key holds the whole
 * connector, so an edited connector gets a new session. Without `signIn`, the
 * query only reads the session that a sign-in left.
 */
export const createSynologySessionQueryOptions = ({
  connector,
  signIn,
}: {
  connector: SynologyConnectorDocType
  signIn?: () => Promise<SynologyConnectorSession>
}) =>
  queryOptions({
    queryKey: ["synology-session", connector],
    queryFn: signIn ?? skipToken,
    staleTime: SYNOLOGY_SESSION_MAX_AGE_MS,
    gcTime: SYNOLOGY_SESSION_MAX_AGE_MS,
    networkMode: "always",
  })
