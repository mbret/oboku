import {
  type CollectionDocType,
  ReadingStateState,
  difference,
} from "@oboku/shared"
import { useLocalSettings } from "../settings/useLocalSettings"
import { useLiveQuery$, useSignalValue } from "reactjrx"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
} from "../queries/queryClient"
import { useDatabase } from "../rxdb/RxDbProvider"
import { skipToken } from "@tanstack/react-query"
import { combineLatest, map, switchMap } from "rxjs"
import type { DeepReadonlyArray, MangoQuery } from "rxdb"
import {
  libraryStateSignal,
  selectIsLibraryUnlocked,
} from "../library/books/states"
import { intersection } from "@oboku/shared"
import { observeBooks } from "../books/dbHelpers"

type CollectionReadingState = "ongoing" | "finished" | "unread" | undefined

export const collectionPassesNotInterestedFilter = ({
  collectionBooks,
  isNotInterested,
  notInterestedBookIds,
}: {
  collectionBooks: DeepReadonlyArray<string>
  isNotInterested: "with" | "none" | "only" | undefined
  notInterestedBookIds: string[]
}) => {
  if (isNotInterested === "only") {
    return collectionBooks.length === 0
      ? false
      : intersection(collectionBooks, notInterestedBookIds).length > 0
  }

  if (isNotInterested === "none" && collectionBooks.length > 0) {
    return difference(collectionBooks, notInterestedBookIds).length > 0
  }

  return true
}

export const useCollections = ({
  queryObj,
  bookIds,
  ids,
  isNotInterested,
  readingState = "any",
  ...options
}: {
  queryObj?: MangoQuery<CollectionDocType>
  enabled?: boolean
  bookIds?: DeepReadonlyArray<string>
  /**
   * `with`: will show all collections
   * `none`: will not return collections containing only not interested books
   * `only`: will return collections containing only not interested books
   */
  isNotInterested?: "with" | "none" | "only" | undefined
  readingState?: CollectionReadingState | "any"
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
      "collections",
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
      ? function observeCollections() {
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
              const protectedBookIds = protectedBooks.map(({ _id }) => _id)
              const heldBookIds = new Set([
                ...protectedBookIds,
                ...visibleBooks.map(({ _id }) => _id),
              ])
              const notInterestedBookIds = visibleBooks
                .filter(({ isNotInterested }) => !!isNotInterested)
                .map(({ _id }) => _id)

              const finalQueryObj: MangoQuery<CollectionDocType> = {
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

              const collections$ =
                db.collections.obokucollection.find(finalQueryObj).$

              return collections$.pipe(
                map((collections) =>
                  collections
                    /**
                     * @important
                     *
                     * Filter out collections containing protected books
                     */
                    .filter((collection) => {
                      if (
                        includeProtected ||
                        collection.books.length === 0 ||
                        showCollectionWithProtectedContent ===
                          "hasNormalContent"
                      )
                        return true

                      const hasProtectedBook =
                        intersection(collection.books, protectedBookIds)
                          .length > 0

                      if (hasProtectedBook) return false

                      return true
                    })
                    /**
                     * @important
                     *
                     * Filter out collections based on interest content.
                     * The only case is if we only want not interested, in
                     * this case we want collections that contains at least
                     * one of the not interested book.
                     */
                    .filter((collection) =>
                      collectionPassesNotInterestedFilter({
                        collectionBooks: collection.books.filter((id) =>
                          heldBookIds.has(id),
                        ),
                        isNotInterested,
                        notInterestedBookIds,
                      }),
                    )
                    /**
                     * Filter collection by reading state
                     */
                    .filter((collection) => {
                      const booksFromCollection = visibleBooks.filter((book) =>
                        collection.books.includes(book._id),
                      )

                      const collectionReadingState =
                        booksFromCollection.reduce<
                          CollectionReadingState | undefined
                        >((acc, book) => {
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
                        }, undefined) ?? "unread"

                      if (
                        (readingState === "ongoing" &&
                          collectionReadingState !== "ongoing") ||
                        (readingState === "finished" &&
                          collectionReadingState !== "finished") ||
                        (readingState === "unread" &&
                          collectionReadingState !== "unread")
                      ) {
                        return false
                      }

                      return true
                    })
                    .map((item) => item?.toJSON() as CollectionDocType),
                ),
              )
            }),
          )
        }
      : skipToken,
    ...options,
  })
}
