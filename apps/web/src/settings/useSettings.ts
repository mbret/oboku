import { skipToken } from "@tanstack/react-query"
import { useLiveQuery$ } from "reactjrx"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
} from "../queries/queryClient"
import { useDatabase } from "../rxdb/RxDbProvider"
import { map } from "rxjs"

export const useSettings = (options: { enabled?: boolean } = {}) => {
  const { db } = useDatabase()

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "settings"),
    queryFn: db
      ? function observeSettings() {
          return db.settings
            .findOne()
            .$.pipe(map((entry) => entry?.toJSON() ?? null))
        }
      : skipToken,
    /**
     * We always want instant feedback for these settings for the user.
     */
    gcTime: Infinity,
    ...options,
  })
}
