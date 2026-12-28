import { Logger } from "@nestjs/common"
import { sum } from "@oboku/shared"
import type createNano from "nano"
import { fetchByIds, find, retryFn } from "../couch/dbHelpers.js"
import { mapUserDatabases } from "../couch/mapUserDatabases.js"
import type { BookListsMigrationResponseDto } from "./migration.dto.js"
import { writeDocs } from "./writeDocs.js"

const logger = new Logger("MigrationService")

const MIGRATION_NAME = "Book lists"

type UserDb = Pick<createNano.DocumentScope<unknown>, "find" | "fetch" | "bulk">

const findListsWithBooks = async (
  userDb: UserDb,
  model: "obokucollection" | "tag",
) => {
  const lists = await find(userDb, model, { selector: {} })

  return lists.filter(({ books }) => (books ?? []).length > 0)
}

const toListIdsByBook = (
  lists: ReadonlyArray<{ _id: string; books: ReadonlyArray<string> }>,
) => {
  const listIdsByBook = new Map<string, string[]>()

  for (const { _id, books } of lists) {
    for (const bookId of new Set(books)) {
      listIdsByBook.set(bookId, [...(listIdsByBook.get(bookId) ?? []), _id])
    }
  }

  return listIdsByBook
}

const toMissingIds = (listIds: string[] = [], idsOnBook: string[] = []) =>
  listIds.filter((listId) => !idsOnBook.includes(listId))

/**
 * Writes the books first. A list keeps only the ids of the books that CouchDB
 * refused, so a run that stops halfway loses no pair. Every other id leaves the
 * list: the next run would put the book back on a shelf that the user took it
 * off since.
 */
const migrateBookListsOfUser = async (userDb: UserDb) => {
  const shelves = await findListsWithBooks(userDb, "obokucollection")
  const tags = await findListsWithBooks(userDb, "tag")
  const shelfIdsByBook = toListIdsByBook(shelves)
  const tagIdsByBook = toListIdsByBook(tags)
  const listedBooks = await fetchByIds(
    userDb,
    "book",
    Array.from(new Set([...shelfIdsByBook.keys(), ...tagIdsByBook.keys()])),
  )
  const bookUpdates = listedBooks.flatMap(function toBookUpdate(book) {
    const missingShelfIds = toMissingIds(
      shelfIdsByBook.get(book._id),
      book.collections,
    )
    const missingTagIds = toMissingIds(tagIdsByBook.get(book._id), book.tags)
    const isUpToDate = missingShelfIds.length + missingTagIds.length === 0

    return isUpToDate
      ? []
      : [
          {
            ...book,
            collections: [...(book.collections ?? []), ...missingShelfIds],
            tags: [...(book.tags ?? []), ...missingTagIds],
          },
        ]
  })
  const refusedBookIds = await writeDocs(userDb, bookUpdates, {
    migrationName: MIGRATION_NAME,
  })
  const listUpdates = [...shelves, ...tags].map((list) => ({
    ...list,
    books: list.books.filter((bookId) => refusedBookIds.has(bookId)),
  }))
  const refusedListIds = await writeDocs(userDb, listUpdates, {
    migrationName: MIGRATION_NAME,
  })

  return {
    booksUpdated: bookUpdates.length - refusedBookIds.size,
    listsUpdated: listUpdates.length - refusedListIds.size,
    refusedWrites: refusedBookIds.size + refusedListIds.size,
  }
}

/**
 * Moves the `books` of every user's shelves and tags to the `collections` and
 * the `tags` of the books. Drops the id of a missing book.
 */
export const migrateBookLists = async (
  db: createNano.ServerScope,
): Promise<BookListsMigrationResponseDto> => {
  logger.log(`${MIGRATION_NAME}: starting`)

  const resultsPerUser = await mapUserDatabases(
    db,
    async function migrateBookListsOfUserDatabase({ dbName, email }, progress) {
      const result = await retryFn(function migrateUserDb() {
        return migrateBookListsOfUser(db.use(dbName))
      })

      logger.log(
        `${progress} ${email}: ${MIGRATION_NAME}: ${JSON.stringify(result)}`,
      )

      return result
    },
  )
  const response = {
    usersMigrated: resultsPerUser.filter(
      ({ booksUpdated, listsUpdated }) => booksUpdated + listsUpdated > 0,
    ).length,
    booksUpdated: sum(resultsPerUser.map(({ booksUpdated }) => booksUpdated)),
    listsUpdated: sum(resultsPerUser.map(({ listsUpdated }) => listsUpdated)),
    refusedWrites: sum(
      resultsPerUser.map(({ refusedWrites }) => refusedWrites),
    ),
  }

  logger.log(`${MIGRATION_NAME}: ${JSON.stringify(response)}`)

  return response
}
