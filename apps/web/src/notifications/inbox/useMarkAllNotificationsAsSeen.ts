import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import {
  type NotificationsUnreadCountResponse,
  notificationsMarkAllAsSeen,
} from "@oboku/shared"
import { type HttpApiClientWeb, useHttpClientApi } from "../../http"
import { useActiveProfileId } from "../../profiles/active/activeProfileId"
import { createNotificationMutationOptions } from "./createNotificationMutationOptions"
import { markAllSeenMutationKey, unreadCountQueryKey } from "./queryKeys"

export const markAllSeenMutationOptions = (
  queryClient: QueryClient,
  httpClientApi: HttpApiClientWeb,
  profileId: string | undefined,
) =>
  createNotificationMutationOptions({
    queryClient,
    httpClientApi,
    profileId,
    mutationKey: markAllSeenMutationKey,
    mutationFn: function markAllNotificationsAsSeen() {
      return notificationsMarkAllAsSeen({ client: httpClientApi.sdkClient })
    },
    updateNotifications: (notifications, _vars: undefined) =>
      notifications.map((n) =>
        n.seenAt ? n : { ...n, seenAt: new Date().toISOString() },
      ),
    updateUnreadCount: () => {
      queryClient.setQueryData<NotificationsUnreadCountResponse>(
        unreadCountQueryKey(profileId),
        (old) => (old ? { count: 0 } : old),
      )
    },
  })

export const useMarkAllNotificationsAsSeen = () => {
  const queryClient = useQueryClient()
  const httpClientApi = useHttpClientApi()
  const activeProfileId = useActiveProfileId()

  return useMutation(
    markAllSeenMutationOptions(queryClient, httpClientApi, activeProfileId),
  )
}
