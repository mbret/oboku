import {
  compareDesc,
  createBookDefaults,
  getReadingStateUpdatedTime,
  sortByTitleComparator,
} from "@oboku/shared"
import { ensureDatabase, useDatabase } from "../rxdb"
import { Logger } from "../debug/logger.shared"
import { useMemo } from "react"
import type { BookQueryResult } from "./states"
import { getMetadataFromBook } from "./metadata"
import { useRefreshBookMetadata } from "./useRefreshBookMetadata"
import { type UseMutationOptions, useMutation } from "@tanstack/react-query"
import { useMutation$ } from "reactjrx"
import { incrementalBookMutation } from "./incrementalBookMutation"

export const useRemoveTagFromBook = (
  options?: Pick<UseMutationOptions, "meta">,
) => {
  const { db } = useDatabase()

  return useMutation({
    ...options,
    mutationFn: async ({ _id, tagId }: { _id: string; tagId: string }) => {
      const book = await ensureDatabase(db).book.findOne(_id).exec()

      return book?.incrementalUpdate({ $pullAll: { tags: [tagId] } })
    },
  })
}

export const useAddTagToBook = (options?: Pick<UseMutationOptions, "meta">) => {
  const { db } = useDatabase()

  return useMutation({
    ...options,
    mutationFn: async ({ _id, tagId }: { _id: string; tagId: string }) => {
      const book = await ensureDatabase(db).book.findOne(_id).exec()

      return book?.incrementalUpdate({ $addToSet: { tags: tagId } })
    },
  })
}

export const useAddShelfToBook = (options?: Pick<UseMutationOptions, "meta">) =>
  useMutation$({
    ...options,
    mutationFn: ({ _id, shelfId }: { _id: string; shelfId: string }) =>
      incrementalBookMutation(_id, function addShelf(book) {
        return book.incrementalUpdate({ $addToSet: { collections: shelfId } })
      }),
  })

export const useRemoveShelfFromBook = (
  options?: Pick<UseMutationOptions, "meta">,
) =>
  useMutation$({
    ...options,
    mutationFn: ({ _id, shelfId }: { _id: string; shelfId: string }) =>
      incrementalBookMutation(_id, function removeShelf(book) {
        return book.incrementalUpdate({ $pullAll: { collections: [shelfId] } })
      }),
  })

export const useAddBook = () => {
  // React Compiler cannot lower this function yet, so it bails out here.
  // TODO: re-check on a newer React Compiler; drop this opt-out once it compiles.
  "use no memo"

  const { db: database } = useDatabase()
  const refreshMetadata = useRefreshBookMetadata()

  const addBook = async ({
    book,
    link,
    skipMetadataRefresh = false,
  }: {
    book?: Partial<Parameters<NonNullable<typeof database>["book"]["post"]>[0]>
    link: Parameters<NonNullable<typeof database>["link"]["safeInsert"]>[0]
    skipMetadataRefresh?: boolean
  }) => {
    try {
      if (database) {
        const linkToInsert = {
          ...link,
          data: link.type === "URI" ? (link.data ?? {}) : (link.data ?? null),
        }
        const linkAdded = await database.link.safeInsert(linkToInsert)

        const { tags, ...rest } = book || {}
        const newBook = await database.book.post({
          ...createBookDefaults(),
          tags: tags || [],
          links: [linkAdded.primary],
          ...rest,
        })

        if (!skipMetadataRefresh) {
          refreshMetadata(newBook._id)
        }

        return { book: newBook, link: linkAdded }
      }
    } catch (e) {
      Logger.error(e)
    }
  }

  return [addBook] as [typeof addBook]
}

export const useBooksSortedBy = (
  books: BookQueryResult[] | undefined,
  sorting: "date" | "activity" | "alpha" | undefined,
) => {
  return useMemo(() => sortBooksBy(books ?? [], sorting), [books, sorting])
}

export const sortBooksBy = (
  books: BookQueryResult[],
  sorting: "date" | "activity" | "alpha" | undefined,
) => {
  switch (sorting) {
    case "date": {
      return [...books].sort((a, b) => compareDesc(a.createdAt, b.createdAt))
    }
    case "activity": {
      return [...books].sort(function compareByLatestReadingActivity(a, b) {
        const aTime = getReadingStateUpdatedTime(a)
        const bTime = getReadingStateUpdatedTime(b)

        if (aTime === undefined) return 1
        if (bTime === undefined) return -1

        return bTime - aTime
      })
    }
    case "alpha": {
      return books
        .map((book) => ({
          book,
          title: getMetadataFromBook(book).title?.toString() ?? "",
        }))
        .sort((a, b) => sortByTitleComparator(a.title, b.title))
        .map(({ book }) => book)
    }
    default:
      return books
  }
}
