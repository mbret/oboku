import { useInfiniteQuery } from "@tanstack/react-query"
import { useHttpClientApi } from "../../http"
import { useEnabledWhileAuthenticated } from "../../auth"
import { useActiveProfileId } from "../../profiles/active/activeProfileId"
import { createInboxNotificationsQueryOptions } from "./queryKeys"

export const useInboxNotifications = () => {
  const httpClientApi = useHttpClientApi()
  const activeProfileId = useActiveProfileId()
  const enabled = useEnabledWhileAuthenticated()

  return useInfiniteQuery({
    ...createInboxNotificationsQueryOptions({
      httpClientApi,
      profileId: activeProfileId,
    }),
    enabled,
  })
}
