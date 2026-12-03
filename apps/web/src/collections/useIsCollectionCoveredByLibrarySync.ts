import type { CollectionDocType } from "@oboku/shared"
import type { DeepReadonlyObject } from "rxdb"
import { useLiveQuery$ } from "reactjrx"
import { switchMap } from "rxjs"
import {
  createRxdbQueryDefaultOptions,
  RXDB_QUERY_KEY_PREFIX,
} from "../queries/queryClient"
import { latestDatabase$ } from "../rxdb/RxDbProvider"
import { observeIsCollectionCoveredByLibrarySync } from "./dbHelpers"

export const useIsCollectionCoveredByLibrarySync = (
  collection?: Pick<
    DeepReadonlyObject<CollectionDocType>,
    "librarySyncIds"
  > | null,
) => {
  const librarySyncIds = collection?.librarySyncIds ?? []

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: [
      RXDB_QUERY_KEY_PREFIX,
      "isCollectionCoveredByLibrarySync",
      librarySyncIds,
    ],
    enabled: !!collection,
    queryFn: function observeIsCollectionCovered() {
      return latestDatabase$.pipe(
        switchMap(function observeIsCoveredInDatabase(db) {
          return observeIsCollectionCoveredByLibrarySync(db, {
            librarySyncIds,
          })
        }),
      )
    },
  })
}
