import {
  defaultShouldDehydrateQuery,
  type Query,
  type QueryKey,
  type SkipToken,
  type UseQueryOptions,
} from "@tanstack/react-query"
import { NEVER, type Observable } from "rxjs"
import type { Database } from "../rxdb"

declare module "@tanstack/react-query" {
  interface Register {
    queryMeta: {
      /**
       * The query is not tied to the signed-in session (deployment-level data
       * like the web config, or device-level data like the profiles list), so
       * it is excluded from the per-user-session reset on sign-out / account
       * switch and stays available on the signed-out screens.
       */
      survivesSessionReset?: boolean
      /**
       * Show the error toast when the query fails. Queries show none by
       * default, unlike mutations: most of them back a screen that shows
       * its own error.
       */
      notifyErrors?: boolean
      /**
       * Opt this query into the shared react-query offline snapshot. The
       * snapshot is busted on every release, so it is a warm-start nicety, not
       * durable storage — queries that own their durability elsewhere (rxdb,
       * the web config's dedicated cache) simply don't opt in.
       *
       * Invariant: a persisted query that is per-user session data (not
       * `survivesSessionReset`) MUST scope its key by the active profile id.
       * The sign-out scrub drops session data from the snapshot, but a reload
       * can beat it; an unscoped session key then lets the previous user's
       * cache resurface for the next profile on a shared device, while a
       * profile-scoped key reads a different slot per profile and cannot mix.
       * See `notifications/inbox/queryKeys` for the reference pattern; the
       * persister's dev guard flags violations of this rule.
       */
      persist?: boolean
    }
  }
}

export const API_QUERY_KEY_PREFIX = "api" as const
const RXDB_QUERY_KEY_PREFIX = "rxdb" as const

/**
 * The key of a query on the local database. It holds the token of `db`, so
 * the query of a database that is opened again never shares a key with the
 * query of the previous instance.
 */
export const createRxdbQueryKey = <TParts extends ReadonlyArray<unknown>>(
  db: Pick<Database, "token"> | undefined,
  ...parts: TParts
): [typeof RXDB_QUERY_KEY_PREFIX, string | null, ...TParts] => [
  RXDB_QUERY_KEY_PREFIX,
  db?.token ?? null,
  ...parts,
]

/**
 * Whether a query's current state is worth writing to the shared offline
 * snapshot: a successful query that has opted in via `meta.persist`.
 * Callers add their own scope where needed (e.g. session-surviving only).
 */
export const shouldPersistQueryState = (query: Query) =>
  !!query.meta?.persist && defaultShouldDehydrateQuery(query)

export const createRxdbQueryDefaultOptions = (): Pick<
  UseQueryOptions,
  "networkMode"
> => ({
  // they run on local database, never on network so they have no network constraints.
  networkMode: "always",
})

/**
 * The query function of a query on the local database while no database is
 * open. It never emits, so the query reads as loading until a database opens
 * and the query moves to the key of that database.
 */
export const waitForDatabase = () => NEVER

/**
 * The options of a query on the local database that a factory builds. The
 * explicit type keeps `skipToken` from widening to `symbol`.
 */
export type RxdbQueryOptions<TData> = ReturnType<
  typeof createRxdbQueryDefaultOptions
> & {
  queryKey: QueryKey
  queryFn: SkipToken | (() => Observable<TData>)
}
