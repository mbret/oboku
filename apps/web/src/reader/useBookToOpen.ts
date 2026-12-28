import type { BookDocType } from "@oboku/shared"
import type { DeepReadonly } from "rxdb"
import { createBookQueryOptions } from "../books/states"
import { useEnsureQueryData$ } from "../queries/useEnsureQueryData$"
import { useDatabase } from "../rxdb/RxDbProvider"

/**
 * The book the reader opens at its bookmark, read from the database once the
 * book may open. In a reading session, its bookmark then holds any position the
 * KOReader position check took from the server. `undefined` until the book may
 * open. `null` when the book does not open at its bookmark, as in preview: it
 * then opens at the start.
 */
export const useBookToOpen = ({
  bookId,
  opensAtBookmark,
  mayOpen,
}: {
  bookId: string
  opensAtBookmark: boolean
  mayOpen: boolean
}): DeepReadonly<BookDocType> | null | undefined => {
  const { db } = useDatabase()
  const { queryKey, queryFn } = createBookQueryOptions({
    db,
    id: opensAtBookmark && mayOpen ? bookId : undefined,
  })
  const { data: book } = useEnsureQueryData$({
    // Its own key, so the book is read from the database: the live book
    // query's cache can still hold the book from before the check's write.
    queryKey: [...queryKey, "toOpen"],
    queryFn,
  })

  if (!opensAtBookmark) return null

  const isBookMissing = book === null

  if (isBookMissing) return undefined

  return book
}
