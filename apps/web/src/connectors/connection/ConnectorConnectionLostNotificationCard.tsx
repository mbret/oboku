import { Trans, useLingui } from "@lingui/react/macro"
import type { ConnectableConnectorType } from "@oboku/shared"
import { generatePath } from "react-router"
import type { ConnectionLostNotificationCardProps } from "../../integrations/plugins/types"
import { ROUTES } from "../../navigation/routes"
import { NotificationCardBase } from "../../notifications/inbox/cards/NotificationCardBase"
import { NotificationLinkButton } from "../../notifications/inbox/cards/NotificationLinkButton"
import { CONNECTOR_DETAILS, toConnectorLabel } from "../connectorDetails"
import { useConnector } from "../useConnector"

export function ConnectorConnectionLostNotificationCard({
  notification,
  connectorType,
}: ConnectionLostNotificationCardProps & {
  connectorType: ConnectableConnectorType
}) {
  const { t } = useLingui()
  const { data: connector, isPending } = useConnector({
    id: notification.data.connectorId,
    type: connectorType,
  })
  const { label } = CONNECTOR_DETAILS[connectorType]

  if (isPending) return null

  const isConnectorDeleted = !connector

  if (isConnectorDeleted) {
    return (
      <NotificationCardBase
        notification={notification}
        title={t`Connection lost`}
        body={t`One of your ${label} connectors was disconnected because its password was refused.`}
      />
    )
  }

  const connectorName = toConnectorLabel(connector)

  return (
    <NotificationCardBase
      notification={notification}
      title={t`Connection lost`}
      body={t`Your ${label} connector ${connectorName} was disconnected because its password was refused. Your OPDS servers do not serve its books until you connect it again.`}
      cta={
        <NotificationLinkButton
          notification={notification}
          to={generatePath(ROUTES.INTEGRATION_CONNECTORS_EDIT, {
            type: connector.type,
            id: connector.id,
          })}
        >
          <Trans>Connect again</Trans>
        </NotificationLinkButton>
      }
    />
  )
}
