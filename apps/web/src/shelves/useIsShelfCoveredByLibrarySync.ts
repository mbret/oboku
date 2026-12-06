import { skipToken } from "@tanstack/react-query"
import type { ShelfDocType } from "@oboku/shared"
import type { DeepReadonlyObject } from "rxdb"
import { useLiveQuery$ } from "reactjrx"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
} from "../queries/queryClient"
import { useDatabase } from "../rxdb/RxDbProvider"
import { observeIsShelfCoveredByLibrarySync } from "./dbHelpers"

export const useIsShelfCoveredByLibrarySync = (
  shelf?: Pick<DeepReadonlyObject<ShelfDocType>, "librarySyncIds"> | null,
) => {
  const { db } = useDatabase()
  const librarySyncIds = shelf?.librarySyncIds ?? []

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(
      db,
      "isShelfCoveredByLibrarySync",
      librarySyncIds,
    ),
    enabled: !!shelf,
    queryFn: db
      ? function observeIsShelfCovered() {
          return observeIsShelfCoveredByLibrarySync(db, {
            librarySyncIds,
          })
        }
      : skipToken,
  })
}
