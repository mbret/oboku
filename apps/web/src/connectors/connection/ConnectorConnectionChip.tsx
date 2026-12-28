import { useLingui } from "@lingui/react/macro"
import { ConnectorStatusChip } from "../ConnectorStatusChip"
import { useConnectorConnection } from "./useConnectorConnection"

export function ConnectorConnectionChip({
  connectorId,
}: {
  connectorId: string
}) {
  const { data: connection } = useConnectorConnection({ connectorId })
  const { t } = useLingui()

  switch (connection?.status) {
    case "connected":
      return (
        <ConnectorStatusChip
          size="small"
          label={t({ message: "Connected", context: "status of a connector" })}
        />
      )
    case "connector-changed":
      return (
        <ConnectorStatusChip
          size="small"
          color="warning"
          label={t({ message: "Changed", context: "status of a connector" })}
        />
      )
    default:
      return null
  }
}
