import { Logger } from "@nestjs/common"
import type { SynchronizeAbleItem } from "../../../integrations/plugins/types.js"
import { atomicUpdate } from "../../../couch/dbHelpers.js"
import type { BookDocType } from "@oboku/shared"
import type { BookLists } from "../bookLists.js"
import type { SyncCandidates } from "../candidates.js"
import type { Context } from "../types.js"

const logger = new Logger("synchronizeBookWithParentShelves")

export const synchronizeBookWithParentShelves = async (
  book: Pick<BookDocType, "_id" | "collections">,
  parents: SynchronizeAbleItem[],
  context: Context,
  {
    bookLists,
    candidates,
  }: {
    bookLists: Pick<BookLists, "add">
    candidates: Pick<SyncCandidates, "findShelves">
  },
) => {
  if (parents.length === 0) {
    // @todo remove shelves from the book ?
    return
  }

  logger.log(
    `[synchronizeBookWithParentShelves] ${book._id} with ${parents.length} parents`,
  )

  const parentIdentities = parents.map(function toParentIdentity(parent) {
    return context.plugin.toShelfIdentity(parent, context)
  })
  const parentMatches = await candidates.findShelves(parentIdentities)
  const shelfById = new Map(
    parentMatches.map(({ shelf }) => [shelf._id, shelf]),
  )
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
  const shelvesNotInBookYet = parentShelves.filter(
    ({ _id }) => !book.collections.includes(_id),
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
