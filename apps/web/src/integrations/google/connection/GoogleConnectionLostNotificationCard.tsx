import { Trans, useLingui } from "@lingui/react/macro"
import { NotificationCardBase } from "../../../notifications/inbox/cards/NotificationCardBase"
import { NotificationLinkButton } from "../../../notifications/inbox/cards/NotificationLinkButton"
import { getSourceIntegrationPath } from "../../plugins/sourceUrlSegment"
import type { ConnectionLostNotificationCardProps } from "../../plugins/types"

export function GoogleConnectionLostNotificationCard({
  notification,
}: ConnectionLostNotificationCardProps) {
  const { t } = useLingui()

  return (
    <NotificationCardBase
      notification={notification}
      title={t`Connection lost`}
      body={t`Your Google account was disconnected because Google refused oboku's access. oboku's server cannot reach your Google Drive books until you connect your account again.`}
      cta={
        <NotificationLinkButton
          notification={notification}
          to={getSourceIntegrationPath(notification.data.source)}
        >
          <Trans>Connect again</Trans>
        </NotificationLinkButton>
      }
    />
  )
}
