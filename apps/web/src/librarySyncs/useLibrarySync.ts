import { skipToken } from "@tanstack/react-query"
import { map } from "rxjs"
import { useDatabase } from "../rxdb/RxDbProvider"
import { useLiveQuery$ } from "reactjrx"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
} from "../queries/queryClient"

export const useLibrarySync = (id?: string) => {
  const { db } = useDatabase()

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "librarySync", id ?? "-1"),
    enabled: !!id,
    queryFn: db
      ? function observeLibrarySync() {
          return db.datasource
            .findOne({ selector: { _id: id } })
            .$.pipe(map((entry) => entry?.toJSON() ?? null))
        }
      : skipToken,
  })
}
