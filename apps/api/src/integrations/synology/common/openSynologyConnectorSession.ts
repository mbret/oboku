import type { SettingsConnectorType } from "@oboku/shared"
import type {
  SynologyApiCredentials,
  SynologySessionAuth,
} from "@oboku/synology"
import type createNano from "nano"
import { findConnector } from "../../plugins/connectorHelpers.js"
import type { SynologyRequestSession } from "./dsmRequests.js"

type SynologyConnectorType = Extract<
  SettingsConnectorType,
  "synology-drive" | "synology-file-station"
>

/** How a Synology source signs in to the NAS of one of its connectors. */
export type SynologyConnectorSignIn = {
  connectorType: SynologyConnectorType
  signIn: (
    auth: SynologySessionAuth,
    options: { allowSelfSigned?: boolean },
  ) => Promise<SynologyRequestSession>
}

/**
 * Signs in to the NAS of the connector `connectorId` with the password of
 * `providerCredentials`, through the sign-in of a Synology source.
 *
 * @throws the errors of `findConnector` and of `signIn`, and an `Error`
 * without `providerCredentials` or `db`.
 */
export const openSynologyConnectorSession = async ({
  connectorId,
  connectorType,
  db,
  providerCredentials,
  signIn,
}: SynologyConnectorSignIn & {
  connectorId: string | undefined
  db: createNano.DocumentScope<unknown> | undefined
  providerCredentials: SynologyApiCredentials | undefined
}) => {
  if (!providerCredentials || !db) {
    throw new Error(
      "Synology credentials (password) and connector are required",
    )
  }

  const connector = await findConnector({
    db,
    connectorId,
    type: connectorType,
  })

  return signIn(
    {
      ...providerCredentials,
      baseUrl: connector.url,
      username: connector.username,
    },
    { allowSelfSigned: connector.allowSelfSigned },
  )
}
