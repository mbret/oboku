import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import {
  type NotificationsArchiveData,
  type NotificationsUnreadCountResponse,
  notificationsArchive,
} from "@oboku/shared"
import { type HttpApiClientWeb, useHttpClientApi } from "../../http"
import { useActiveProfileId } from "../../profiles/active/activeProfileId"
import { createNotificationMutationOptions } from "./createNotificationMutationOptions"
import {
  archiveMutationKey,
  findPreviousNotification,
  unreadCountQueryKey,
} from "./queryKeys"

export const archiveMutationOptions = (
  queryClient: QueryClient,
  httpClientApi: HttpApiClientWeb,
  profileId: string | undefined,
) =>
  createNotificationMutationOptions({
    queryClient,
    httpClientApi,
    profileId,
    mutationKey: archiveMutationKey,
    mutationFn: function archiveNotification({
      id,
    }: NotificationsArchiveData["path"]) {
      return notificationsArchive({
        client: httpClientApi.sdkClient,
        path: { id },
      })
    },
    updateNotifications: (notifications, { id }) =>
      notifications.filter((n) => n.id !== id),
    updateUnreadCount: ({ id }, snapshot) => {
      const removed = findPreviousNotification(snapshot, id)

      if (removed && !removed.seenAt) {
        queryClient.setQueryData<NotificationsUnreadCountResponse>(
          unreadCountQueryKey(profileId),
          (old) => (old ? { count: Math.max(0, old.count - 1) } : old),
        )
      }
    },
  })

export const useArchiveNotification = () => {
  const queryClient = useQueryClient()
  const httpClientApi = useHttpClientApi()
  const activeProfileId = useActiveProfileId()

  return useMutation(
    archiveMutationOptions(queryClient, httpClientApi, activeProfileId),
  )
}
