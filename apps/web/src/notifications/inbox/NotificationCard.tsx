import { memo } from "react"
import type { InboxNotification } from "./queryKeys"
import { SyncFinishedNotificationCard } from "./cards/SyncFinishedNotificationCard"
import { AdminBroadcastNotificationCard } from "./cards/AdminBroadcastNotificationCard"

export const NotificationCard = memo(function NotificationCard({
  notification,
}: {
  notification: InboxNotification
}) {
  switch (notification.kind) {
    case "sync_finished":
      return <SyncFinishedNotificationCard notification={notification} />
    case "admin_broadcast":
      return <AdminBroadcastNotificationCard notification={notification} />
    default:
      return null
  }
})
