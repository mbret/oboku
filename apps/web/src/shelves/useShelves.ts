import { skipToken } from "@tanstack/react-query"
import { type ShelfDocType, ReadingStateState } from "@oboku/shared"
import { useLocalSettings } from "../settings/useLocalSettings"
import { useLiveQuery$, useSignalValue } from "reactjrx"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
} from "../queries/queryClient"
import { useDatabase } from "../rxdb/RxDbProvider"
import { combineLatest, map, switchMap } from "rxjs"
import type { DeepReadonlyArray, MangoQuery } from "rxdb"
import {
  libraryStateSignal,
  selectIsLibraryUnlocked,
} from "../library/books/states"
import { observeBooks } from "../books/dbHelpers"

type ShelfReadingState = "ongoing" | "finished" | "unread" | undefined

export const shelfPassesNotInterestedFilter = ({
  shelfBooks,
  isNotInterested,
  notInterestedBookIds,
}: {
  shelfBooks: DeepReadonlyArray<string>
  isNotInterested: "with" | "none" | "only" | undefined
  notInterestedBookIds: ReadonlySet<string>
}) => {
  if (isNotInterested === "only") {
    return !new Set(shelfBooks).isDisjointFrom(notInterestedBookIds)
  }

  if (isNotInterested === "none" && shelfBooks.length > 0) {
    return !new Set(shelfBooks).isSubsetOf(notInterestedBookIds)
  }

  return true
}

export const useShelves = ({
  queryObj,
  bookIds,
  ids,
  isNotInterested,
  readingState = "any",
  ...options
}: {
  queryObj?: MangoQuery<ShelfDocType>
  enabled?: boolean
  bookIds?: DeepReadonlyArray<string>
  /**
   * `with`: will show all shelves
   * `none`: will not return shelves containing only not interested books
   * `only`: will return shelves containing at least one not interested book
   */
  isNotInterested?: "with" | "none" | "only" | undefined
  readingState?: ShelfReadingState | "any"
  ids?: DeepReadonlyArray<string>
} = {}) => {
  const { db } = useDatabase()
  const serializedBookIds = JSON.stringify(bookIds)
  const serializedIds = JSON.stringify(ids)
  const isLibraryUnlocked = useSignalValue(
    libraryStateSignal,
    selectIsLibraryUnlocked,
  )
  const { showCollectionWithProtectedContent } = useLocalSettings()
  const includeProtected = isLibraryUnlocked

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(
      db,
      "get",
      "shelves",
      {
        serializedBookIds,
        serializedIds,
        showCollectionWithProtectedContent,
        includeProtected,
        isNotInterested,
        readingState,
      },
      queryObj,
    ),
    queryFn: db
      ? function observeShelves() {
          const protectedBooks$ = observeBooks({
            db,
            protected: "only",
          })

          const visibleBooks$ = observeBooks({
            db,
            protected: includeProtected ? "with" : "none",
          })

          /**
           * @important
           *
           * We need to get all the books since we use them
           * to check whether it's safe or not later
           */
          return combineLatest([protectedBooks$, visibleBooks$]).pipe(
            switchMap(([protectedBooks, visibleBooks]) => {
              const protectedBookIds = new Set(
                protectedBooks.map(({ _id }) => _id),
              )
              const heldBookIds = new Set([
                ...protectedBookIds,
                ...visibleBooks.map(({ _id }) => _id),
              ])
              const notInterestedBookIds = new Set(
                visibleBooks
                  .filter(({ isNotInterested }) => !!isNotInterested)
                  .map(({ _id }) => _id),
              )

              const finalQueryObj: MangoQuery<ShelfDocType> = {
                ...queryObj,
                selector: {
                  ...queryObj?.selector,
                  ...(ids && {
                    _id: {
                      $in: Array.from(ids),
                    },
                  }),
                  ...(bookIds && {
                    books: {
                      $in: Array.from(bookIds),
                    },
                  }),
                },
              }

              const shelves$ =
                db.collections.obokucollection.find(finalQueryObj).$

              return shelves$.pipe(
                map((shelves) =>
                  shelves
                    /**
                     * @important
                     *
                     * Filter out shelves containing protected books
                     */
                    .filter((shelf) => {
                      if (
                        includeProtected ||
                        shelf.books.length === 0 ||
                        showCollectionWithProtectedContent ===
                          "hasNormalContent"
                      )
                        return true

                      const hasProtectedBook = shelf.books.some((bookId) =>
                        protectedBookIds.has(bookId),
                      )

                      if (hasProtectedBook) return false

                      return true
                    })
                    /**
                     * @important
                     *
                     * Filter out shelves based on interest content.
                     * The only case is if we only want not interested, in
                     * this case we want shelves that contain at least
                     * one not interested book.
                     */
                    .filter((shelf) =>
                      shelfPassesNotInterestedFilter({
                        shelfBooks: shelf.books.filter((id) =>
                          heldBookIds.has(id),
                        ),
                        isNotInterested,
                        notInterestedBookIds,
                      }),
                    )
                    /**
                     * Filter shelves by reading state
                     */
                    .filter((shelf) => {
                      const booksFromShelf = visibleBooks.filter((book) =>
                        shelf.books.includes(book._id),
                      )

                      const shelfReadingState =
                        booksFromShelf.reduce<ShelfReadingState | undefined>(
                          (acc, book) => {
                            const bookState = book.readingStateCurrentState

                            if (acc === "ongoing") return "ongoing"
                            if (bookState === ReadingStateState.Reading)
                              return "ongoing"
                            if (bookState === ReadingStateState.Finished) {
                              return acc === "unread" ? "ongoing" : "finished"
                            }
                            if (bookState === ReadingStateState.NotStarted) {
                              // If previous state was finished, now it's ongoing (mixed states)
                              return acc === "finished" ? "ongoing" : "unread"
                            }

                            return acc
                          },
                          undefined,
                        ) ?? "unread"

                      if (
                        (readingState === "ongoing" &&
                          shelfReadingState !== "ongoing") ||
                        (readingState === "finished" &&
                          shelfReadingState !== "finished") ||
                        (readingState === "unread" &&
                          shelfReadingState !== "unread")
                      ) {
                        return false
                      }

                      return true
                    })
                    .map((item) => item?.toJSON() as ShelfDocType),
                ),
              )
            }),
          )
        }
      : skipToken,
    ...options,
  })
}
