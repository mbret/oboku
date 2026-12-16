import { ConnectorStatusChip } from "../ConnectorStatusChip"
import { useConnectorConnection } from "./useConnectorConnection"

export function ConnectorConnectionChip({
  connectorId,
}: {
  connectorId: string
}) {
  const { data: connection } = useConnectorConnection({ connectorId })

  switch (connection?.status) {
    case "connected":
      return <ConnectorStatusChip size="small" label="Connected" />
    case "connector-changed":
      return (
        <ConnectorStatusChip size="small" color="warning" label="Changed" />
      )
    default:
      return null
  }
}
