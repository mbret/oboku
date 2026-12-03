import { Logger } from "@nestjs/common"
import type { CollectionDocType, TagsDocType } from "@oboku/shared"
import {
  bufferTime,
  catchError,
  concatMap,
  filter,
  from,
  groupBy,
  ignoreElements,
  lastValueFrom,
  mergeMap,
  of,
  Subject,
  toArray,
} from "rxjs"
import { addBooksToList } from "../../couch/dbHelpers.js"
import type { Context } from "./types.js"

const logger = new Logger("sync/bookLists")

/**
 * How long the books that join one collection or tag wait to be added to it
 * in one write. A locked library hides a collection once a protected book
 * joins it, so the wait stays short.
 */
const BOOK_LIST_WRITE_INTERVAL_MS = 5_000

export type BookListJoin =
  | {
      rx_model: "obokucollection"
      list: Partial<CollectionDocType> & { _id: string }
      bookId: string
    }
  | {
      rx_model: "tag"
      list: Partial<TagsDocType> & { _id: string }
      bookId: string
    }

const toListKey = ({ rx_model, list }: BookListJoin) =>
  `${rx_model}:${list._id}`

const addJoinedBooksToList = async (
  ctx: Pick<Context, "db" | "syncReport">,
  joins: ReadonlyArray<BookListJoin>,
) => {
  const [join] = joins

  if (!join) return

  const addedBookIds = await addBooksToList(
    ctx.db,
    join.rx_model,
    join.list._id,
    joins.map(({ bookId }) => bookId),
  )
  const addedBooks = addedBookIds.map((_id) => ({ _id }))

  logger.log(
    `${join.rx_model} ${join.list._id}: ${addedBooks.length} of ${joins.length} joined books added`,
  )

  if (join.rx_model === "obokucollection") {
    if (addedBooks.length > 0) {
      ctx.syncReport.addBooksToCollection({
        collection: join.list,
        books: addedBooks,
      })
    }

    return
  }

  for (const book of addedBooks) {
    ctx.syncReport.addOrUpdateBookToTag({ tag: join.list, book })
  }
}

/**
 * Adds the books of a sync to the `books` of their collections and tags. Every
 * book of a sync can join the same collection or tag, so the books that join
 * a list within {@link BOOK_LIST_WRITE_INTERVAL_MS} go into one write, and a
 * list has one write at a time.
 *
 * `close` writes the books that joined since the last write, and resolves
 * once every write is done. It rejects with the first write that failed.
 */
export const createBookLists = (ctx: Pick<Context, "db" | "syncReport">) => {
  const joins = new Subject<BookListJoin>()
  const writeFailures = lastValueFrom(
    joins.pipe(
      groupBy(toListKey),
      mergeMap(function writeListInBatches(listJoins) {
        return listJoins.pipe(
          bufferTime(BOOK_LIST_WRITE_INTERVAL_MS),
          filter((batch) => batch.length > 0),
          concatMap(function writeBatch(batch) {
            return from(addJoinedBooksToList(ctx, batch)).pipe(
              ignoreElements(),
              catchError((failure: unknown) => of(failure)),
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
