import { useMutation } from "@tanstack/react-query"
import { useRemoveDownloadFile } from "../download/useRemoveDownloadFile"
import type { Database } from "../rxdb"
import { useDatabase } from "../rxdb"

export type RemoveBooksPayload = {
  bookIds: readonly string[]
}

type RemoveDownload = ReturnType<typeof useRemoveDownloadFile>["mutateAsync"]

const getUniqueValues = <T>(values: readonly T[]) => Array.from(new Set(values))

const removeBooks = async ({
  bookIds,
  db,
  removeDownload,
}: {
  bookIds: readonly string[]
  db: Database
  removeDownload: RemoveDownload
}) => {
  const uniqueBookIds = getUniqueValues(bookIds)
  const booksById = await db.book.findByIds(uniqueBookIds).exec()

  await Promise.all(
    uniqueBookIds.map(async (bookId) => {
      const book = booksById.get(bookId)

      if (!book) {
        throw new Error(`Book ${bookId} not found`)
      }

      await book.incrementalRemove()
      await removeDownload({ bookId })
    }),
  )
}

export const useRemoveBooks = () => {
  const { mutateAsync: removeDownload } = useRemoveDownloadFile()
  const { db } = useDatabase()

  return useMutation({
    mutationFn: async function removeBooksFromLibrary(
      payload: RemoveBooksPayload,
    ) {
      if (!db) {
        throw new Error("Database not found")
      }

      return removeBooks({
        bookIds: payload.bookIds,
        db,
        removeDownload,
      })
    },
  })
}
