import type { CollectionDocType } from "@oboku/shared"
import { skipToken } from "@tanstack/react-query"
import type { DeepReadonlyObject } from "rxdb"
import { useLiveQuery$ } from "reactjrx"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
} from "../queries/queryClient"
import { useDatabase } from "../rxdb/RxDbProvider"
import { observeIsCollectionCoveredByLibrarySync } from "./dbHelpers"

export const useIsCollectionCoveredByLibrarySync = (
  collection?: Pick<
    DeepReadonlyObject<CollectionDocType>,
    "librarySyncIds"
  > | null,
) => {
  const { db } = useDatabase()
  const librarySyncIds = collection?.librarySyncIds ?? []

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(
      db,
      "isCollectionCoveredByLibrarySync",
      librarySyncIds,
    ),
    enabled: !!collection,
    queryFn: db
      ? function observeIsCollectionCovered() {
          return observeIsCollectionCoveredByLibrarySync(db, {
            librarySyncIds,
          })
        }
      : skipToken,
  })
}
