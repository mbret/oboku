import type { ConnectionLostNotificationDto } from "@oboku/shared"
import { ConnectorConnectionLostNotificationCard } from "../../../connectors/connection/ConnectorConnectionLostNotificationCard"
import { GoogleConnectionLostNotificationCard } from "../../../integrations/google/connection/GoogleConnectionLostNotificationCard"

export function ConnectionLostNotificationCard({
  notification,
}: {
  notification: ConnectionLostNotificationDto
}) {
  const { source } = notification.data

  return source === "google" ? (
    <GoogleConnectionLostNotificationCard notification={notification} />
  ) : (
    <ConnectorConnectionLostNotificationCard
      notification={notification}
      connectorType={source}
    />
  )
}
