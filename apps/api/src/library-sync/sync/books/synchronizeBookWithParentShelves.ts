import { Logger } from "@nestjs/common"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import { atomicUpdate } from "../../../couch/dbHelpers.js"
import { fetchDocumentStates } from "../../../couch/fetchDocumentStates.js"
import type { BookDocType } from "@oboku/shared"
import type { BookLists } from "../bookLists.js"
import type { ShelfCandidate, SyncCandidates } from "../candidates.js"
import type { Context } from "../types.js"

const logger = new Logger("synchronizeBookWithParentShelves")

/**
 * Joins the book and one shelf of each of its parents. For each parent,
 * it picks the matching shelf that the library sync's credentials reach,
 * else the first match.
 */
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

  const shelvesOfParents = parents.map(function findParentShelves(parent) {
    const shelfIdentity = context.plugin.toShelfIdentity(parent, context)

    return candidates.findShelves(shelfIdentity)
  })
  const { liveIds } = await fetchDocumentStates(
    context.db,
    shelvesOfParents.flat().map(({ _id }) => _id),
  )

  const shelfById = new Map<string, ShelfCandidate>()

  for (const shelvesOfParent of shelvesOfParents) {
    const liveShelves = shelvesOfParent.filter(({ _id }) => liveIds.has(_id))
    const best =
      liveShelves.find((c) => c.isUsingSameSourceCredentials) ?? liveShelves[0]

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
