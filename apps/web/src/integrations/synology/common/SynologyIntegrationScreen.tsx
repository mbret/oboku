import { ConnectorIntegrationScreen } from "../../../connectors/ConnectorIntegrationScreen"
import { isConnectorOfType } from "../../../rxdb/collections/settings"
import { SynologySessionChip } from "./SynologySessionChip"
import type { SynologyConnectorType } from "./synologySessionQueryOptions"

/** The integration screen of a Synology source: its connectors, with their sessions. */
export function SynologyIntegrationScreen({
  connectorType,
  title,
}: {
  connectorType: SynologyConnectorType
  title: string
}) {
  return (
    <ConnectorIntegrationScreen
      title={title}
      connectorType={connectorType}
      renderConnectorStatus={function renderSessionChip(connector) {
        return isConnectorOfType(connector, connectorType) ? (
          <SynologySessionChip connector={connector} />
        ) : null
      }}
    />
  )
}
