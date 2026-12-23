import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import {
  type NotificationsMarkAsSeenData,
  type NotificationsUnreadCountResponse,
  notificationsMarkAsSeen,
} from "@oboku/shared"
import { type HttpApiClientWeb, useHttpClientApi } from "../../http"
import { useActiveProfileId } from "../../profiles/active/activeProfileId"
import { createNotificationMutationOptions } from "./createNotificationMutationOptions"
import {
  findPreviousNotification,
  markSeenMutationKey,
  unreadCountQueryKey,
} from "./queryKeys"

export const markSeenMutationOptions = (
  queryClient: QueryClient,
  httpClientApi: HttpApiClientWeb,
  profileId: string | undefined,
) =>
  createNotificationMutationOptions({
    queryClient,
    httpClientApi,
    profileId,
    mutationKey: markSeenMutationKey,
    mutationFn: function markNotificationAsSeen({
      id,
    }: NotificationsMarkAsSeenData["path"]) {
      return notificationsMarkAsSeen({
        client: httpClientApi.sdkClient,
        path: { id },
      })
    },
    updateNotifications: (notifications, { id }) =>
      notifications.map((n) =>
        n.id === id ? { ...n, seenAt: new Date().toISOString() } : n,
      ),
    updateUnreadCount: ({ id }, snapshot) => {
      const target = findPreviousNotification(snapshot, id)

      if (target && !target.seenAt) {
        queryClient.setQueryData<NotificationsUnreadCountResponse>(
          unreadCountQueryKey(profileId),
          (old) => (old ? { count: Math.max(0, old.count - 1) } : old),
        )
      }
    },
  })

export const useMarkNotificationAsSeen = () => {
  const queryClient = useQueryClient()
  const httpClientApi = useHttpClientApi()
  const activeProfileId = useActiveProfileId()

  return useMutation(
    markSeenMutationOptions(queryClient, httpClientApi, activeProfileId),
  )
}
