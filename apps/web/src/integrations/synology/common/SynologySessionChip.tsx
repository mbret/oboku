import type { SettingsConnectorDocType } from "@oboku/shared"
import { useQuery } from "@tanstack/react-query"
import { ConnectorStatusChip } from "../../../connectors/ConnectorStatusChip"
import { useConnector } from "../../../connectors/useConnector"
import {
  createSynologySessionQueryOptions,
  type SynologyConnectorType,
} from "./useSynologySession"

function SignedInChip({
  connector,
}: {
  connector: Extract<SettingsConnectorDocType, { type: SynologyConnectorType }>
}) {
  const { isSuccess: isSignedIn } = useQuery(
    createSynologySessionQueryOptions({ connector }),
  )

  return isSignedIn ? (
    <ConnectorStatusChip size="small" label="Signed in" />
  ) : null
}

/** "Signed in" while oboku keeps a session for the connector. It never signs in. */
export function SynologySessionChip({
  connectorId,
  connectorType,
}: {
  connectorId: string
  connectorType: SynologyConnectorType
}) {
  const { data: connector } = useConnector({
    id: connectorId,
    type: connectorType,
  })

  return connector ? <SignedInChip connector={connector} /> : null
}
