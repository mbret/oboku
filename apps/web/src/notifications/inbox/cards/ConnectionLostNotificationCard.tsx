import type { ConnectionLostNotificationCardProps } from "../../../integrations/plugins/types"
import { getPluginByType } from "../../../integrations/plugins/configure"

export function ConnectionLostNotificationCard({
  notification,
}: ConnectionLostNotificationCardProps) {
  const { ConnectionLostNotificationCard: SourceNotificationCard } =
    getPluginByType(notification.data.source)

  if (!SourceNotificationCard) return null

  return <SourceNotificationCard notification={notification} />
}
