import { useLiveQuery$ } from "reactjrx"
import { useDatabase } from "../rxdb/RxDbProvider"
import { map } from "rxjs"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
  waitForDatabase,
} from "../queries/queryClient"

export const useSecret = (secretId?: string) => {
  const { db } = useDatabase()

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "secrets", "byId", secretId),
    enabled: !!secretId,
    queryFn: db
      ? function observeSecret() {
          return db.secret
            .findOne(secretId ?? "-1")
            .$.pipe(map((document) => document?.toJSON() ?? null))
        }
      : waitForDatabase,
  })
}
