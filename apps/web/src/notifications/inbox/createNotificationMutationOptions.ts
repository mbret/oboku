import type { MutationKey, QueryClient } from "@tanstack/react-query"
import type { HttpApiClientWeb } from "../../http"
import {
  type InboxNotification,
  type NotificationCacheSnapshot,
  cancelAndSnapshotNotificationQueries,
  invalidateNotificationQueries,
  rollbackNotificationCaches,
  updateInboxNotifications,
} from "./queryKeys"

export const createNotificationMutationOptions = <TVariables, TData>({
  queryClient,
  httpClientApi,
  profileId,
  mutationKey,
  mutationFn,
  updateNotifications,
  updateUnreadCount,
}: {
  queryClient: QueryClient
  httpClientApi: HttpApiClientWeb
  profileId: string | undefined
  mutationKey: MutationKey
  mutationFn: (variables: TVariables) => Promise<TData>
  updateNotifications: (
    notifications: InboxNotification[],
    variables: TVariables,
  ) => InboxNotification[]
  updateUnreadCount: (
    variables: TVariables,
    snapshot: NotificationCacheSnapshot,
  ) => void
}) => ({
  mutationKey,
  networkMode: "online" as const,
  mutationFn,
  onMutate: async (variables: TVariables) => {
    const snapshot = await cancelAndSnapshotNotificationQueries(
      queryClient,
      httpClientApi,
      profileId,
    )

    updateInboxNotifications(
      queryClient,
      httpClientApi,
      profileId,
      (notifications) => updateNotifications(notifications, variables),
    )
    updateUnreadCount(variables, snapshot)

    return snapshot
  },
  onError: (
    _err: unknown,
    _vars: TVariables,
    context: NotificationCacheSnapshot | undefined,
  ) =>
    rollbackNotificationCaches(queryClient, httpClientApi, profileId, context),
  onSettled: () => invalidateNotificationQueries(queryClient, profileId),
})
