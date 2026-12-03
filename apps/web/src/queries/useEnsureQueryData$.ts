import {
  type NetworkMode,
  type QueryKey,
  skipToken,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { type EnsureQueryFn$, ensureQueryData$ } from "./ensureQueryData$"

const ENSURE_QUERY_KEY_PREFIX = "ensureQueryData$"

/**
 * Resolves the first available result (or error) of a query through
 * `ensureQueryData$` and never updates afterwards, even while other
 * observers keep the query cache live. The snapshot is memoized under a
 * private `[ENSURE_QUERY_KEY_PREFIX, queryKey]` cache entry scoped to the
 * consumers' lifetime, so concurrent consumers share one resolution and a
 * key change resolves a fresh one. Gate resolution with a `skipToken`
 * queryFn.
 *
 * The freeze assumes invalidations stay prefix-scoped (the app norm): an
 * unfiltered `invalidateQueries`/`resetQueries` sweep bypasses `staleTime`
 * and would re-resolve the snapshot.
 *
 * Resolution is cache-first, so the network mode defaults to `"always"` —
 * pausing offline would block even warm-cache reads. Pass `"online"` for a
 * network-bound source that should pause instead of settling as an error.
 */
export function useEnsureQueryData$<
  TQueryFnData = unknown,
  TQueryKey extends QueryKey = QueryKey,
>(options: {
  queryKey: TQueryKey
  queryFn: EnsureQueryFn$<TQueryFnData>
  networkMode?: NetworkMode
}): { data: TQueryFnData | undefined; error: unknown } {
  const queryClient = useQueryClient()

  return useQuery({
    queryKey: [ENSURE_QUERY_KEY_PREFIX, options.queryKey],
    networkMode: options.networkMode ?? "always",
    queryFn:
      options.queryFn === skipToken
        ? skipToken
        : function resolveFirstResult({ signal }) {
            return ensureQueryData$(queryClient, { ...options, signal })
          },
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    retry: false,
  })
}
