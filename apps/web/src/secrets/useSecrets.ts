import { useLiveQuery$ } from "reactjrx"
import { useDatabase } from "../rxdb/RxDbProvider"
import { map } from "rxjs"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
  waitForDatabase,
} from "../queries/queryClient"

export const useSecrets = () => {
  const { db } = useDatabase()

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "secrets", "all"),
    queryFn: db
      ? function observeSecrets() {
          return db.secret
            .find({})
            .$.pipe(map((secrets) => secrets.map((secret) => secret.toJSON())))
        }
      : waitForDatabase,
  })
}
