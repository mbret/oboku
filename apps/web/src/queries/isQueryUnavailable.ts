import type { UseQueryResult } from "@tanstack/react-query"

/**
 * A query with no data that is paused while the browser is offline. A
 * disabled query is not unavailable: it waits for what it needs, such as the
 * database or a session, and counts as loading.
 */
export const isQueryUnavailable = ({
  isPending,
  fetchStatus,
}: Pick<UseQueryResult, "isPending" | "fetchStatus">) =>
  isPending && fetchStatus === "paused"
