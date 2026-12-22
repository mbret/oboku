import {
  infiniteQueryOptions,
  type useQueryClient,
} from "@tanstack/react-query"
import {
  type NotificationsListData,
  type NotificationsListResponse,
  type NotificationsUnreadCountResponse,
  notificationsList,
} from "@oboku/shared"
import type { HttpApiClientWeb } from "../../http"
import { API_QUERY_KEY_PREFIX } from "../../queries/queryClient"

/**
 * Notifications are per-user session data persisted under the shared offline
 * snapshot, so their keys are scoped to the profile they belong to. Even if the
 * sign-out snapshot scrub loses its race with a reload, a different profile
 * reads a different key and can never surface the previous user's cache.
 */
export const inboxNotificationsQueryKey = (profileId: string | undefined) =>
  [API_QUERY_KEY_PREFIX, "notifications", profileId, "list"] as const
export const unreadCountQueryKey = (profileId: string | undefined) =>
  [API_QUERY_KEY_PREFIX, "notifications", profileId, "unread-count"] as const

export const markSeenMutationKey = [
  API_QUERY_KEY_PREFIX,
  "notifications",
  "markSeen",
] as const
export const markAllSeenMutationKey = [
  API_QUERY_KEY_PREFIX,
  "notifications",
  "markAllSeen",
] as const
export const archiveMutationKey = [
  API_QUERY_KEY_PREFIX,
  "notifications",
  "archive",
] as const

export type InboxNotification =
  NotificationsListResponse["notifications"][number]

const NEWEST_NOTIFICATIONS: NonNullable<NotificationsListData["query"]> = {}

export const createInboxNotificationsQueryOptions = ({
  httpClientApi,
  profileId,
}: {
  httpClientApi: HttpApiClientWeb
  profileId: string | undefined
}) =>
  infiniteQueryOptions({
    queryKey: inboxNotificationsQueryKey(profileId),
    queryFn: async function fetchInboxNotificationsPage({ pageParam, signal }) {
      const { data } = await notificationsList({
        client: httpClientApi.sdkClient,
        query: pageParam,
        signal,
      })

      return data
    },
    initialPageParam: NEWEST_NOTIFICATIONS,
    getNextPageParam: ({ nextCursor }) =>
      nextCursor === null ? null : { cursor: nextCursor },
    select: ({ pages }) => pages.flatMap(({ notifications }) => notifications),
    staleTime: 15 * 1000,
    gcTime: Infinity,
    refetchInterval: 30 * 1000,
    meta: { persist: true },
  })

type QueryClient = ReturnType<typeof useQueryClient>

export const invalidateNotificationQueries = async (
  queryClient: QueryClient,
  profileId: string | undefined,
) => {
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: inboxNotificationsQueryKey(profileId),
    }),
    queryClient.invalidateQueries({ queryKey: unreadCountQueryKey(profileId) }),
  ])
}

export const cancelAndSnapshotNotificationQueries = async (
  queryClient: QueryClient,
  httpClientApi: HttpApiClientWeb,
  profileId: string | undefined,
) => {
  await Promise.all([
    queryClient.cancelQueries({
      queryKey: inboxNotificationsQueryKey(profileId),
    }),
    queryClient.cancelQueries({ queryKey: unreadCountQueryKey(profileId) }),
  ])

  return {
    previousNotifications: queryClient.getQueryData(
      createInboxNotificationsQueryOptions({ httpClientApi, profileId })
        .queryKey,
    ),
    previousCount: queryClient.getQueryData<NotificationsUnreadCountResponse>(
      unreadCountQueryKey(profileId),
    ),
  }
}

export type NotificationCacheSnapshot = Awaited<
  ReturnType<typeof cancelAndSnapshotNotificationQueries>
>

export const findPreviousNotification = (
  { previousNotifications }: NotificationCacheSnapshot,
  id: number,
) =>
  previousNotifications?.pages
    .flatMap(({ notifications }) => notifications)
    .find((notification) => notification.id === id)

export const updateInboxNotifications = (
  queryClient: QueryClient,
  httpClientApi: HttpApiClientWeb,
  profileId: string | undefined,
  update: (notifications: InboxNotification[]) => InboxNotification[],
) => {
  queryClient.setQueryData(
    createInboxNotificationsQueryOptions({ httpClientApi, profileId }).queryKey,
    (inbox) =>
      inbox && {
        ...inbox,
        pages: inbox.pages.map((page) => ({
          ...page,
          notifications: update(page.notifications),
        })),
      },
  )
}

export const rollbackNotificationCaches = (
  queryClient: QueryClient,
  httpClientApi: HttpApiClientWeb,
  profileId: string | undefined,
  context?: NotificationCacheSnapshot,
) => {
  if (context?.previousNotifications) {
    queryClient.setQueryData(
      createInboxNotificationsQueryOptions({ httpClientApi, profileId })
        .queryKey,
      context.previousNotifications,
    )
  }
  if (context?.previousCount) {
    queryClient.setQueryData(
      unreadCountQueryKey(profileId),
      context.previousCount,
    )
  }
}
