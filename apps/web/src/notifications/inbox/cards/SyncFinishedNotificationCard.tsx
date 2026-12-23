import { memo } from "react"
import type { SyncFinishedNotificationDto } from "@oboku/shared"
import { ROUTES } from "../../../navigation/routes"
import { NotificationCardBase } from "./NotificationCardBase"
import { NotificationLinkButton } from "./NotificationLinkButton"

export const SyncFinishedNotificationCard = memo(
  function SyncFinishedNotificationCard({
    notification,
  }: {
    notification: SyncFinishedNotificationDto
  }) {
    return (
      <NotificationCardBase
        notification={notification}
        cta={
          <NotificationLinkButton
            notification={notification}
            to={ROUTES.SYNC_REPORTS}
          >
            Open reports
          </NotificationLinkButton>
        }
      />
    )
  },
)
