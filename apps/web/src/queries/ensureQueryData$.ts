import {
  type QueryClient,
  type QueryKey,
  type SkipToken,
  skipToken,
} from "@tanstack/react-query"
import {
  defer,
  firstValueFrom,
  fromEvent,
  type Observable,
  takeUntil,
} from "rxjs"

export type EnsureQueryFn$<TQueryFnData> =
  | SkipToken
  | Observable<TQueryFnData>
  | (() => Observable<TQueryFnData>)

/**
 * Observable flavour of `queryClient.ensureQueryData`: resolves the first
 * available value for the query and seeds the cache with it when the entry
 * was empty. It deliberately bypasses the tanstack fetch machinery so the
 * query's registered `queryFn` is never swapped out from under live
 * `useLiveQuery$` observers of the same key — the trade-off being that retry
 * options do not apply and a concurrent cold call may subscribe the source
 * twice.
 *
 * `signal` is the abort signal of the query that runs it. An abort stops the
 * wait for a first value, so a source that never emits, such as a query
 * waiting for the database, leaves no query fetching once its key moves.
 */
export const ensureQueryData$ = async <TQueryFnData>(
  queryClient: QueryClient,
  options: {
    queryKey: QueryKey
    queryFn: EnsureQueryFn$<TQueryFnData>
    signal: AbortSignal
  },
): Promise<TQueryFnData> => {
  const cachedData = queryClient.getQueryData<TQueryFnData>(options.queryKey)

  if (cachedData !== undefined) return cachedData

  const { queryFn } = options

  if (queryFn === skipToken) {
    throw new Error("ensureQueryData$ requires a queryFn, received skipToken")
  }

  const source$ = defer(function subscribeQuerySource() {
    return typeof queryFn === "function" ? queryFn() : queryFn
  })

  const firstValue = await firstValueFrom(
    source$.pipe(takeUntil(fromEvent(options.signal, "abort"))),
  )

  const isCacheStillEmpty =
    queryClient.getQueryData(options.queryKey) === undefined

  if (isCacheStillEmpty) {
    queryClient.setQueryData(options.queryKey, firstValue)
  }

  return firstValue
}
