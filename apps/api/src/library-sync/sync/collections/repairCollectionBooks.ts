import { Logger } from "@nestjs/common"
import type nano from "nano"
import type { Context } from "../types.js"
import { addBooksToList, find } from "../../../couch/dbHelpers.js"

const logger = new Logger("sync/repairCollectionBooks")

/**
 * Adds to the collection each book that lists the collection but that the
 * collection does not list.
 *
 * It removes no id from the collection, even the id of a deleted book: a
 * rewrite can drop a device's unpushed edit to the collection.
 *
 * @returns the collection as read before the repair, with the repaired
 * `books`, or `undefined` when it is missing or deleted.
 */
export const repairCollectionBooks = async ({
  ctx,
  collectionId,
}: {
  ctx: Pick<Context, "syncReport"> & {
    db: Pick<nano.DocumentScope<unknown>, "find" | "get" | "insert">
  }
  collectionId: string
}) => {
  const booksListingCollection = await find(ctx.db, "book", {
    selector: { collections: { $elemMatch: { $eq: collectionId } } },
    fields: ["_id"],
  })
  const { list: collection, addedBookIds } = await addBooksToList(
    ctx.db,
    "obokucollection",
    collectionId,
    booksListingCollection.map(({ _id }) => _id),
  )
  const isAnyBookAdded = addedBookIds.length > 0

  if (!collection) return undefined

  if (isAnyBookAdded) {
    logger.log(`${collectionId} has ${addedBookIds.join(",")} missed books`)

    ctx.syncReport.addBooksToCollection({
      collection,
      books: addedBookIds.map((_id) => ({ _id })),
    })
  }

  return { ...collection, books: [...collection.books, ...addedBookIds] }
}
