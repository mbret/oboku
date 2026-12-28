import type { ReactNode } from "react"
import { LaunchRounded } from "@mui/icons-material"
import { Button } from "@mui/material"
import type { NotificationsListResponse } from "@oboku/shared"
import { Link } from "react-router"
import { useMarkNotificationAsSeen } from "../useMarkNotificationAsSeen"

export function NotificationLinkButton({
  notification,
  to,
  children,
}: {
  notification: NotificationsListResponse[number]
  to: string
  children: ReactNode
}) {
  const { mutate: markAsSeen } = useMarkNotificationAsSeen()

  return (
    <Button
      component={Link}
      to={to}
      size="small"
      variant="contained"
      startIcon={<LaunchRounded />}
      onClick={function markAsSeenOnce() {
        if (!notification.seenAt) markAsSeen({ id: notification.id })
      }}
    >
      {children}
    </Button>
  )
}
