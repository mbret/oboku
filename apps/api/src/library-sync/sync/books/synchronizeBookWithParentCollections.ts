import { Logger } from "@nestjs/common"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import { atomicUpdate } from "../../../couch/dbHelpers.js"
import { fetchDocumentStates } from "../../../couch/fetchDocumentStates.js"
import type { BookDocType } from "@oboku/shared"
import type { BookLists } from "../bookLists.js"
import type { CollectionCandidate, SyncCandidates } from "../candidates.js"
import type { Context } from "../types.js"

const logger = new Logger("synchronizeBookWithParentCollections")

/**
 * Joins the book and one collection of each of its parents. For each parent,
 * it picks the matching collection that the library sync's credentials reach,
 * else the first match.
 */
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

  const collectionsOfParents = parents.map(
    function findParentCollections(parent) {
      const collectionIdentity = context.plugin.toCollectionIdentity(
        parent,
        context,
      )

      return candidates.findCollections(collectionIdentity)
    },
  )
  const { liveIds } = await fetchDocumentStates(
    context.db,
    collectionsOfParents.flat().map(({ _id }) => _id),
  )

  const collectionById = new Map<string, CollectionCandidate>()

  for (const collectionsOfParent of collectionsOfParents) {
    const liveCollections = collectionsOfParent.filter(({ _id }) =>
      liveIds.has(_id),
    )
    const best =
      liveCollections.find((c) => c.isUsingSameSourceCredentials) ??
      liveCollections[0]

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
