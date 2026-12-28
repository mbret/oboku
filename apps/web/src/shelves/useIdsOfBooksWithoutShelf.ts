import { skipToken } from "@tanstack/react-query"
import { useLiveQuery$, useSignalValue } from "reactjrx"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
} from "../queries/queryClient"
import { useDatabase } from "../rxdb/RxDbProvider"
import {
  libraryStateSignal,
  selectIsLibraryUnlocked,
} from "../library/books/states"
import { observeIdsOfBooksWithoutShelf } from "./dbHelpers"

export const useIdsOfBooksWithoutShelf = ({
  isNotInterested,
  enabled = true,
}: {
  isNotInterested?: "with" | "none" | "only" | undefined
  enabled?: boolean
} = {}) => {
  const { db } = useDatabase()
  const isLibraryUnlocked = useSignalValue(
    libraryStateSignal,
    selectIsLibraryUnlocked,
  )

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "idsOfBooksWithoutShelf", {
      isLibraryUnlocked,
      isNotInterested,
    }),
    enabled,
    queryFn: db
      ? function observeBooksWithoutShelf() {
          return observeIdsOfBooksWithoutShelf({
            db,
            includeProtected: isLibraryUnlocked,
            isNotInterested,
          })
        }
      : skipToken,
  })
}
