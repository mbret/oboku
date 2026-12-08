import { Logger } from "@nestjs/common"
import type nano from "nano"
import type { Context } from "../types.js"
import { addBooksToList, fetchByIds, find } from "../../../couch/dbHelpers.js"

const logger = new Logger("sync/repairShelfBooks")

/**
 * Adds to the shelf each book that lists the shelf but that the
 * shelf does not list.
 *
 * It removes no id from the shelf, even the id of a deleted book: a
 * rewrite can drop a device's unpushed edit to the shelf.
 *
 * @returns the shelf as read before the repair, with the repaired
 * `books`, or `undefined` when it is missing or deleted.
 */
export const repairShelfBooks = async ({
  ctx,
  shelfId,
}: {
  ctx: Pick<Context, "syncReport"> & {
    db: Pick<nano.DocumentScope<unknown>, "fetch" | "find" | "get" | "insert">
  }
  shelfId: string
}) => {
  const booksListingShelf = await find(ctx.db, "book", {
    selector: { collections: { $elemMatch: { $eq: shelfId } } },
    fields: ["_id"],
  })
  const { list: shelf, addedBookIds } = await addBooksToList(
    ctx.db,
    "obokucollection",
    shelfId,
    booksListingShelf.map(({ _id }) => _id),
  )
  const isAnyBookAdded = addedBookIds.length > 0

  if (!shelf) return undefined

  if (isAnyBookAdded) {
    logger.log(`${shelfId} has ${addedBookIds.join(",")} missed books`)

    const addedBooks = await fetchByIds(ctx.db, "book", addedBookIds)

    ctx.syncReport.addBooksToShelf({ shelf, books: addedBooks })
  }

  return { ...shelf, books: [...shelf.books, ...addedBookIds] }
}
