import { skipToken } from "@tanstack/react-query"
import { useLiveQuery$, useSignalValue } from "reactjrx"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
} from "../queries/queryClient"
import { map } from "rxjs"
import { useDatabase } from "../rxdb/RxDbProvider"
import { observeEmptyShelf } from "./dbHelpers"
import {
  libraryStateSignal,
  selectIsLibraryUnlocked,
} from "../library/books/states"
import { useConfig } from "../config/useConfig"

export const useShelf = ({
  id,
  isNotInterested,
  enabled = true,
}: {
  id?: string
  isNotInterested?: "with" | "none" | "only" | undefined
  enabled?: boolean
}) => {
  const { db } = useDatabase()
  const { data: config } = useConfig()
  const isLibraryUnlocked = useSignalValue(
    libraryStateSignal,
    selectIsLibraryUnlocked,
  )

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "shelf", id, {
      isLibraryUnlocked,
      isNotInterested,
    }),
    enabled: !!id && !!enabled,
    queryFn: db
      ? function observeShelf() {
          const emptyShelfId = config?.SHELF_EMPTY_ID
          const isEmptyShelf = !!emptyShelfId && id === emptyShelfId
          const shelf$ = isEmptyShelf
            ? observeEmptyShelf({
                db,
                id: emptyShelfId,
                includeProtected: isLibraryUnlocked,
                isNotInterested,
              })
            : db.obokucollection
                .findOne({
                  selector: {
                    _id: id,
                  },
                })
                .$.pipe(map((shelf) => shelf?.toJSON()))

          return shelf$.pipe(map((shelf) => shelf ?? null))
        }
      : skipToken,
  })
}
