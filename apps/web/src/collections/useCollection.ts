import { useLiveQuery$, useSignalValue } from "reactjrx"
import { skipToken } from "@tanstack/react-query"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
} from "../queries/queryClient"
import { map } from "rxjs"
import { useDatabase } from "../rxdb/RxDbProvider"
import { observeEmptyCollection } from "./dbHelpers"
import {
  libraryStateSignal,
  selectIsLibraryUnlocked,
} from "../library/books/states"
import { useConfig } from "../config/useConfig"

export const useCollection = ({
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
    queryKey: createRxdbQueryKey(db, "collection", id, {
      isLibraryUnlocked,
      isNotInterested,
    }),
    enabled: !!id && !!enabled,
    queryFn: db
      ? function observeCollection() {
          const emptyCollectionId = config?.COLLECTION_EMPTY_ID
          const collection$ =
            emptyCollectionId && id === emptyCollectionId
              ? observeEmptyCollection({
                  db,
                  id: emptyCollectionId,
                  includeProtected: isLibraryUnlocked,
                  isNotInterested,
                })
              : db.obokucollection
                  .findOne({
                    selector: {
                      _id: id,
                    },
                  })
                  .$.pipe(map((collection) => collection?.toJSON()))

          return collection$.pipe(
            map((value) => {
              if (!value) return null

              return value
            }),
          )
        }
      : skipToken,
  })
}
