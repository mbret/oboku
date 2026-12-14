import { Logger } from "@nestjs/common"
import {
  bufferTime,
  catchError,
  concatMap,
  defer,
  filter,
  groupBy,
  ignoreElements,
  lastValueFrom,
  mergeMap,
  of,
  Subject,
  toArray,
} from "rxjs"
import { addBooksToList, type BookListDb } from "../../couch/dbHelpers.js"
import type { Context } from "./types.js"
import { toStackWithCauses } from "../../http/stackWithCauses.js"

const logger = new Logger("sync/bookLists")

/**
 * Until the write, a locked library still shows a shelf that a protected
 * book joined, so the wait stays short.
 */
const BOOK_LIST_WRITE_INTERVAL_MS = 5_000

export type BookListJoin = {
  rx_model: "obokucollection" | "tag"
  listId: string
  bookId: string
}

type JoinBatch = [BookListJoin, ...BookListJoin[]]

type BookListsContext = Pick<Context, "syncReport"> & { db: BookListDb }

const toListKey = ({ rx_model, listId }: BookListJoin) =>
  `${rx_model}:${listId}`

const isJoinBatch = (joins: BookListJoin[]): joins is JoinBatch =>
  joins.length > 0

const addJoinedBooksToList = async (
  ctx: BookListsContext,
  joins: JoinBatch,
) => {
  const [{ rx_model, listId }] = joins
  const { list, addedBookIds } = await addBooksToList(
    ctx.db,
    rx_model,
    listId,
    joins.map(({ bookId }) => bookId),
  )
  const addedBooks = addedBookIds.map((_id) => ({ _id }))

  logger.log(
    `${rx_model} ${listId}: ${addedBooks.length} of ${joins.length} joined books added`,
  )

  const isAnyBookAdded = addedBooks.length > 0

  if (!list || !isAnyBookAdded) return

  if (list.rx_model === "obokucollection") {
    ctx.syncReport.addBooksToShelf({ shelf: list, books: addedBooks })

    return
  }

  for (const book of addedBooks) {
    ctx.syncReport.addOrUpdateBookToTag({ tag: list, book })
  }
}

/**
 * Adds the books of a sync to the `books` of their shelves and tags. Every
 * book of a sync can join the same shelf or tag, so the books that join
 * a list within {@link BOOK_LIST_WRITE_INTERVAL_MS} go into one write, and a
 * list has one write at a time.
 *
 * `close` writes the books that joined since the last write, and resolves
 * once every write is done. It rejects with the first write that failed.
 */
export const createBookLists = (ctx: BookListsContext) => {
  const joins = new Subject<BookListJoin>()
  const writeFailures = lastValueFrom(
    joins.pipe(
      groupBy(toListKey),
      mergeMap(function writeListInBatches(listJoins) {
        return listJoins.pipe(
          bufferTime(BOOK_LIST_WRITE_INTERVAL_MS),
          filter(isJoinBatch),
          concatMap(function writeBatch(batch) {
            const [{ rx_model, listId }] = batch

            return defer(function addBatchToList() {
              return addJoinedBooksToList(ctx, batch)
            }).pipe(
              ignoreElements(),
              catchError(function keepFailureForClose(failure: unknown) {
                logger.error(
                  `${rx_model} ${listId}: joined books not added`,
                  toStackWithCauses(failure),
                )

                return of(failure)
              }),
            )
          }),
        )
      }),
      toArray(),
    ),
  )

  return {
    add: function joinList(join: BookListJoin) {
      joins.next(join)
    },
    close: async function writeRemainingJoins() {
      joins.complete()

      const failures = await writeFailures

      if (failures.length > 0) throw failures[0]
    },
  }
}

export type BookLists = ReturnType<typeof createBookLists>
