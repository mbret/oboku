import { Trans } from "@lingui/react/macro"
import { useEffect, useRef } from "react"
import { FetchErrorAlert } from "../../common/alerts/FetchErrorAlert"
import { LoadingAlert } from "../../common/alerts/LoadingAlert"
import { UnavailableAlert } from "../../common/alerts/UnavailableAlert"
import type { useInboxNotifications } from "./useInboxNotifications"

export function OlderNotificationsLoader({
  notificationsQuery: { fetchNextPage, fetchStatus, isEnabled, isError },
}: {
  notificationsQuery: Pick<
    ReturnType<typeof useInboxNotifications>,
    "fetchNextPage" | "fetchStatus" | "isEnabled" | "isError"
  >
}) {
  const loaderRef = useRef<HTMLDivElement>(null)
  const isLoadingBlocked = !isEnabled || fetchStatus === "paused"
  const canLoad = isEnabled && fetchStatus === "idle" && !isError

  useEffect(
    function loadOlderNotificationsOnceInView() {
      if (!loaderRef.current || !canLoad) return

      const observer = new IntersectionObserver(function loadIfInView(entries) {
        const isInView = entries.some((entry) => entry.isIntersecting)

        if (isInView) void fetchNextPage()
      })

      observer.observe(loaderRef.current)

      return function stopWatchingLoader() {
        observer.disconnect()
      }
    },
    [canLoad, fetchNextPage],
  )

  return (
    <div ref={loaderRef}>
      {isError ? (
        <FetchErrorAlert>
          <Trans>
            Something went wrong while loading your notifications. Please try
            again later.
          </Trans>
        </FetchErrorAlert>
      ) : isLoadingBlocked ? (
        <UnavailableAlert>
          <Trans>Your notifications can't be loaded right now.</Trans>
        </UnavailableAlert>
      ) : (
        <LoadingAlert>
          <Trans>Loading notifications…</Trans>
        </LoadingAlert>
      )}
    </div>
  )
}
