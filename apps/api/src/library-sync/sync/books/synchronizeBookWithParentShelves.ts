import { Logger } from "@nestjs/common"
import type {
  ShelfCandidate,
  SynchronizeAbleItem,
} from "../../../plugins/types.js"
import { atomicUpdate, findOne } from "../../../couch/dbHelpers.js"
import { type BookDocType, waitForAll } from "@oboku/shared"
import type { BookLists } from "../bookLists.js"
import type { Context } from "../types.js"

const logger = new Logger("synchronizeBookWithParentShelves")

/**
 * For every parent of the book we look up shelves that match each parent (same resource / link data)
 * via getShelfCandidatesForItem, pick the one that uses the current library sync's credentials,
 * then attach the book and those shelves together.
 */
export const synchronizeBookWithParentShelves = async (
  book: Partial<BookDocType> & { _id: string },
  parents: SynchronizeAbleItem[],
  context: Context,
  bookLists: Pick<BookLists, "add">,
) => {
  if (parents.length === 0) {
    // @todo remove shelves from the book ?
    return
  }

  logger.log(
    `[synchronizeBookWithParentShelves] ${book._id} with ${parents.length} parents`,
  )

  const shelfResults = await waitForAll(
    parents.map((parent) =>
      context.plugin.getShelfCandidatesForItem(parent, context),
    ),
  )

  const shelfById = new Map<string, ShelfCandidate>()

  for (const { shelves } of shelfResults) {
    const best =
      shelves.find((c) => c.isUsingSameSourceCredentials) ?? shelves[0]

    if (best) shelfById.set(best._id, best)
  }

  const parentShelves = Array.from(shelfById.values())

  for (const shelf of parentShelves) {
    const isBookListed = shelf.books.includes(book._id)

    if (!isBookListed) {
      bookLists.add({
        rx_model: "obokucollection",
        listId: shelf._id,
        bookId: book._id,
      })
    }
  }

  const parentShelfIds = parentShelves.map(({ _id }) => _id)

  /**
   * Use case:
   * The book does not have one of the parent shelves yet.
   *
   * Result:
   * We attach all the parent shelves to the book.
   */
  const bookWithShelves = await findOne(
    "book",
    {
      selector: { _id: book._id },
      fields: ["collections", "_id"],
    },
    { db: context.db },
  )

  if (!bookWithShelves) return

  const { collections: bookShelfIds } = bookWithShelves

  const shelvesNotInBookYet = parentShelves.filter(
    ({ _id }) => !bookShelfIds.includes(_id),
  )

  if (shelvesNotInBookYet.length > 0) {
    logger.log(
      `synchronizeBookWithParentShelves ${book._id} has some missing parent shelves. It will be updated to include them`,
    )

    await atomicUpdate(context.db, "book", book._id, (old) => ({
      ...old,
      collections: [...new Set([...old.collections, ...parentShelfIds])],
    }))

    context.syncReport.addShelvesToBook({
      book,
      shelves: shelvesNotInBookYet,
    })
  }
}
