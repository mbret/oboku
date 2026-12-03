import { useLiveQuery$ } from "reactjrx"
import { useDatabase } from "../rxdb/RxDbProvider"
import { map } from "rxjs"
import { skipToken } from "@tanstack/react-query"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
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
      : skipToken,
  })
}
