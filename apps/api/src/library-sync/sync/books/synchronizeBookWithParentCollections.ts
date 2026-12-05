import { Logger } from "@nestjs/common"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import { atomicUpdate } from "../../../couch/dbHelpers.js"
import type { BookDocType } from "@oboku/shared"
import type { BookLists } from "../bookLists.js"
import type { SyncCandidates } from "../candidates.js"
import type { Context } from "../types.js"

const logger = new Logger("synchronizeBookWithParentCollections")

export const synchronizeBookWithParentCollections = async (
  book: Pick<BookDocType, "_id" | "collections">,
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

  const parentIdentities = parents.map(function toParentIdentity(parent) {
    return context.plugin.toCollectionIdentity(parent, context)
  })
  const parentMatches = await candidates.findCollections(parentIdentities)
  const collectionById = new Map(
    parentMatches.map(({ collection }) => [collection._id, collection]),
  )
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
  const collectionsNotInBookYet = parentCollections.filter(
    ({ _id }) => !book.collections.includes(_id),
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
