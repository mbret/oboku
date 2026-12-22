import { groupBooksByList, isBookProtected } from "@oboku/shared"
import { useProtectedTagIds } from "../tags/helpers"
import { useLink } from "../links/states"
import { map } from "rxjs"
import { plugin as localPlugin } from "../integrations/plugins/local"
import { useDatabase } from "../rxdb/RxDbProvider"
import type { Database } from "../rxdb"
import {
  type UseLiveQuery$Options,
  useLiveQuery$,
  useSignalValue,
} from "reactjrx"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
  type RxdbQueryOptions,
} from "../queries/queryClient"
import type { BookDocType } from "@oboku/shared"
import type { DeepReadonlyArray, DeepReadonlyObject, MangoQuery } from "rxdb"
import { observeBook, observeBooks } from "./dbHelpers"
import {
  libraryStateSignal,
  selectIsLibraryUnlocked,
} from "../library/books/states"
import { skipToken } from "@tanstack/react-query"

type UseBooksOptions<TData = DeepReadonlyObject<BookDocType>[]> =
  UseLiveQuery$Options<DeepReadonlyObject<BookDocType>[], unknown, TData>

export const useBooks = <TData = DeepReadonlyObject<BookDocType>[]>({
  queryObj = {},
  isNotInterested,
  ids,
  includeProtected: _includeProtected,
  ...options
}: {
  queryObj?: MangoQuery<BookDocType>
  isNotInterested?: "none" | "with" | "only"
  ids?: DeepReadonlyArray<string>
  includeProtected?: boolean
} & Omit<UseBooksOptions<TData>, "queryFn" | "queryKey"> = {}) => {
  const { db } = useDatabase()
  const serializedIds = JSON.stringify(ids)
  const isLibraryUnlocked = useSignalValue(
    libraryStateSignal,
    selectIsLibraryUnlocked,
  )
  const includeProtected = _includeProtected || isLibraryUnlocked

  return useLiveQuery$<DeepReadonlyObject<BookDocType>[], unknown, TData>({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(
      db,
      "get",
      "many",
      "books",
      { isNotInterested, serializedIds, includeProtected },
      queryObj,
    ),
    queryFn: db
      ? function observeBooksJSON() {
          return observeBooks({
            db,
            protected: includeProtected ? "with" : "none",
            ids,
            isNotInterested,
            queryObj,
          }).pipe(
            map((items) => {
              return items.map((item) => item.toJSON())
            }),
          )
        }
      : skipToken,
    ...options,
  })
}

/**
 * The ids of the books this device holds in a shelf (`collections`) or a tag
 * (`tags`), protected or not, oldest book first. `undefined` while `id` is.
 */
export const useBookIdsByList = ({
  field,
  id,
}: {
  field: "collections" | "tags"
  id: string | undefined
}) => {
  const { db } = useDatabase()

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "bookIdsByList", field),
    queryFn: db
      ? function observeBookIdsByList() {
          return db.book.find({ sort: [{ createdAt: "asc" }] }).$.pipe(
            map(function toBookIdsByList(books): Record<string, string[]> {
              return Object.fromEntries(
                Array.from(
                  groupBooksByList(books, field),
                  function toListEntry([listId, listBooks]) {
                    return [listId, listBooks.map(({ _id }) => _id)]
                  },
                ),
              )
            }),
          )
        }
      : skipToken,
    select: function selectBookIdsOfList(bookIdsByList) {
      return id === undefined ? undefined : (bookIdsByList[id] ?? [])
    },
  })
}

type BookQueryOptions = RxdbQueryOptions<DeepReadonlyObject<BookDocType> | null>

export const createBookQueryOptions = ({
  db,
  id,
}: {
  db: Database | undefined
  id?: string
}): BookQueryOptions => ({
  ...createRxdbQueryDefaultOptions(),
  queryKey: createRxdbQueryKey(db, "bookJSON", { id }),
  queryFn:
    db && id !== undefined
      ? function observeBookJSON() {
          return observeBook({ db, queryObj: id }).pipe(
            map((value) => {
              return value?.toJSON() ?? null
            }),
          )
        }
      : skipToken,
})

export const useBook = ({
  id,
  ...rest
}: {
  id?: string
} & Omit<
  UseLiveQuery$Options<
    DeepReadonlyObject<BookDocType> | null,
    unknown,
    DeepReadonlyObject<BookDocType> | null
  >,
  "queryKey" | "queryFn"
>) => {
  const { db } = useDatabase()

  return useLiveQuery$({
    ...createBookQueryOptions({ db, id }),
    ...rest,
  })
}

export type BookQueryResult = NonNullable<ReturnType<typeof useBook>["data"]>

export const useIsBookLocal = ({ id }: { id?: string }) => {
  const { data: book } = useBook({ id })
  const { data: link } = useLink({
    id: book?.links[0],
  })

  const isLocal = link && link?.type === localPlugin.type

  return { data: isLocal }
}

export const useIsBookProtected = (
  book?: Parameters<typeof isBookProtected>[1] | null,
) => {
  const { data: protectedTagIds, ...rest } = useProtectedTagIds({
    enabled: !!book,
  })

  return {
    ...rest,
    data:
      protectedTagIds && book
        ? isBookProtected(protectedTagIds, book)
        : undefined,
  }
}
