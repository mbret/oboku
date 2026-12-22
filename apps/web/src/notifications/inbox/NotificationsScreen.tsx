import { Trans, useLingui } from "@lingui/react/macro"
import { memo } from "react"
import { Button, Stack } from "@mui/material"
import { Page } from "../../common/Page"
import { EmptyAlert } from "../../common/alerts/EmptyAlert"
import { FetchErrorAlert } from "../../common/alerts/FetchErrorAlert"
import { LoadingAlert } from "../../common/alerts/LoadingAlert"
import { UnavailableAlert } from "../../common/alerts/UnavailableAlert"
import { TopBarNavigation } from "../../navigation/TopBarNavigation"
import { useLocalNotifications } from "./useLocalNotifications"
import { LocalNotificationCard } from "./LocalNotificationCard"
import { useInboxNotifications } from "./useInboxNotifications"
import { useMarkAllNotificationsAsSeen } from "./useMarkAllNotificationsAsSeen"
import { useUnreadNotificationsCount } from "./useUnreadNotificationsCount"
import { NotificationCard } from "./NotificationCard"
import { OlderNotificationsLoader } from "./OlderNotificationsLoader"
import { PageContainer } from "../../common/PageContainer"
import { isQueryUnavailable } from "../../queries/isQueryUnavailable"

export const NotificationsScreen = memo(function NotificationsScreen() {
  const { t } = useLingui()
  const notificationsQuery = useInboxNotifications()
  const {
    data: notifications,
    isLoading: isInitialLoading,
    isError,
    isFetchNextPageError,
    hasNextPage,
  } = notificationsQuery
  const hasError = isError && !isFetchNextPageError
  const { serverUnreadCount } = useUnreadNotificationsCount()
  const markAllNotificationsAsSeen = useMarkAllNotificationsAsSeen()
  const localNotifications = useLocalNotifications()
  const hasLocalNotifications = localNotifications.length > 0
  const isUnavailable = isQueryUnavailable(notificationsQuery)
  const canMarkAllRead =
    serverUnreadCount > 0 && !isUnavailable && !hasError && !isInitialLoading
  const isEmpty =
    notifications?.length === 0 &&
    !hasNextPage &&
    !isInitialLoading &&
    !hasLocalNotifications

  return (
    <Page>
      <TopBarNavigation
        title={t`Notifications`}
        rightComponent={
          <Button
            color="inherit"
            variant="text"
            onClick={() => {
              markAllNotificationsAsSeen.mutate(undefined)
            }}
            disabled={!canMarkAllRead || markAllNotificationsAsSeen.isPending}
          >
            <Trans>Mark all read</Trans>
          </Button>
        }
      />
      <PageContainer>
        <Stack
          sx={{
            py: 2,
            gap: 2,
          }}
        >
          {localNotifications.map((notification) => (
            <LocalNotificationCard
              key={notification.id}
              notification={notification}
            />
          ))}

          {isInitialLoading && (
            <LoadingAlert>
              <Trans>Loading notifications…</Trans>
            </LoadingAlert>
          )}

          {hasError && (
            <FetchErrorAlert>
              <Trans>
                Something went wrong while loading your notifications. Please
                try again later.
              </Trans>
            </FetchErrorAlert>
          )}

          {isUnavailable && (
            <UnavailableAlert>
              <Trans>Your notifications can't be loaded right now.</Trans>
            </UnavailableAlert>
          )}

          {isEmpty && (
            <EmptyAlert>
              <Trans>You do not have any notifications right now.</Trans>
            </EmptyAlert>
          )}

          {notifications?.map((notification) => (
            <NotificationCard
              key={notification.id}
              notification={notification}
            />
          ))}

          {hasNextPage && (
            <OlderNotificationsLoader notificationsQuery={notificationsQuery} />
          )}
        </Stack>
      </PageContainer>
    </Page>
  )
})
