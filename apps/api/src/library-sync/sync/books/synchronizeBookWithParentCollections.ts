import { Logger } from "@nestjs/common"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import { atomicUpdate, findOne } from "../../../couch/dbHelpers.js"
import type { BookDocType } from "@oboku/shared"
import type { BookLists } from "../bookLists.js"
import type { CollectionCandidate, SyncCandidates } from "../candidates.js"
import type { Context } from "../types.js"

const logger = new Logger("synchronizeBookWithParentCollections")

/**
 * For every parent of the book we look up collections that match each parent (same resource / link data),
 * pick the one that uses the current library sync's credentials,
 * then attach the book and those collections together.
 */
export const synchronizeBookWithParentCollections = async (
  book: Partial<BookDocType> & { _id: string },
  parents: SynchronizeAbleItem[],
  context: Context,
  {
    bookLists,
    candidates,
  }: {
    bookLists: Pick<BookLists, "add">
    candidates: Pick<SyncCandidates, "findCollections">
  },
) => {
  if (parents.length === 0) {
    // @todo remove collections from the book ?
    return
  }

  logger.log(
    `[synchronizeBookWithParentCollections] ${book._id} with ${parents.length} parents`,
  )

  const collectionResults = parents.map(function findParentCollections(parent) {
    const collectionIdentity = context.plugin.toCollectionIdentity(
      parent,
      context,
    )

    return candidates.findCollections(collectionIdentity)
  })

  const collectionById = new Map<string, CollectionCandidate>()

  for (const collections of collectionResults) {
    const best =
      collections.find((c) => c.isUsingSameSourceCredentials) ?? collections[0]

    if (best) collectionById.set(best._id, best)
  }

  const parentCollections = Array.from(collectionById.values())

  for (const collection of parentCollections) {
    const isBookListed = collection.books.includes(book._id)

    if (!isBookListed) {
      bookLists.add({
        rx_model: "obokucollection",
        listId: collection._id,
        bookId: book._id,
      })
    }
  }

  const parentCollectionIds = parentCollections.map(({ _id }) => _id)

  /**
   * Use case:
   * The book does not have one of the parent collections yet.
   *
   * Result:
   * We attach all the parent collections to the book.
   */
  const bookWithCollections = await findOne(
    "book",
    {
      selector: { _id: book._id },
      fields: ["collections", "_id"],
    },
    { db: context.db },
  )

  if (!bookWithCollections) return

  const { collections: bookCollections } = bookWithCollections

  const collectionsNotInBookYet = parentCollections.filter(
    ({ _id }) => !bookCollections.includes(_id),
  )

  if (collectionsNotInBookYet.length > 0) {
    logger.log(
      `synchronizeBookWithParentCollections ${book._id} has some missing parent collections. It will be updated to include them`,
    )

    await atomicUpdate(context.db, "book", book._id, (old) => ({
      ...old,
      collections: [...new Set([...old.collections, ...parentCollectionIds])],
    }))

    context.syncReport.addCollectionsToBook({
      book,
      collections: collectionsNotInBookYet,
    })
  }
}
