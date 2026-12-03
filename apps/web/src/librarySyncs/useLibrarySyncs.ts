import { map } from "rxjs"
import { useLiveQuery$, useSignalValue } from "reactjrx"
import { skipToken } from "@tanstack/react-query"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
} from "../queries/queryClient"
import { useDatabase } from "../rxdb/RxDbProvider"
import {
  libraryStateSignal,
  selectIsLibraryUnlocked,
} from "../library/books/states"

export const useLibrarySyncs = () => {
  const { db } = useDatabase()
  const isLibraryUnlocked = useSignalValue(
    libraryStateSignal,
    selectIsLibraryUnlocked,
  )

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "librarySyncs", { isLibraryUnlocked }),
    queryFn: db
      ? function observeLibrarySyncs() {
          const librarySyncs$ = isLibraryUnlocked
            ? db.datasource.find().$
            : db.datasource.find({ selector: { isProtected: { $ne: true } } }).$

          return librarySyncs$.pipe(
            map((items) => items.map((item) => item.toJSON())),
          )
        }
      : skipToken,
  })
}
