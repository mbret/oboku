import { repairCollectionBooks } from "./repairCollectionBooks.js"
import type { Context } from "../types.js"
import { addNewCollection } from "./addNewCollection.js"
import { updateCollection } from "./updateCollection.js"
import { addLibrarySyncToCollection } from "./librarySyncIds.js"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import { Logger } from "@nestjs/common"
import type { SyncCandidates } from "../candidates.js"
import { fetchDocumentStates } from "../../../couch/fetchDocumentStates.js"

const logger = new Logger("sync/registerOrUpdateCollection")

export type SyncedCollection = {
  collectionId: string
  /**
   * Whether the collection uses the credentials of the current library sync,
   * which a metadata refresh needs to read its source.
   */
  usesSameCredentials: boolean
}

export const syncCollection = async ({
  item,
  ctx,
  candidates,
}: {
  ctx: Context
  item: SynchronizeAbleItem
  candidates: Pick<SyncCandidates, "findCollections" | "setCollection">
}): Promise<SyncedCollection> => {
  /**
   * Try to get existing collection by same resource id and link data.
   * Prefer the one that uses the current library sync's credentials so metadata
   * refresh can run correctly.
   */
  const collectionIdentity = ctx.plugin.toCollectionIdentity(item, ctx)
  const matchingCollections = candidates.findCollections(collectionIdentity)
  const { liveIds } = await fetchDocumentStates(
    ctx.db,
    matchingCollections.map(({ _id }) => _id),
  )
  const collections = matchingCollections.filter(({ _id }) => liveIds.has(_id))

  for (const { _id } of matchingCollections) {
    if (!liveIds.has(_id)) candidates.setCollection(_id, undefined)
  }

  const bestCandidate =
    collections.find((c) => c.isUsingSameSourceCredentials) ?? collections[0]

  if (bestCandidate) {
    logger.log(
      `Found an existing collection for ${bestCandidate._id}. Created at ${bestCandidate.createdAt} and last synced at ${bestCandidate.syncAt}`,
    )

    await updateCollection({
      collection: bestCandidate,
      ctx,
      item,
    })

    await addLibrarySyncToCollection(ctx, bestCandidate)
  }

  const collectionId =
    bestCandidate?._id ??
    (await addNewCollection({
      ctx,
      name: item.name,
      linkData: item.linkData,
      linkType: ctx.sourceType,
    }))

  const repairedCollection = await repairCollectionBooks({
    collectionId,
    ctx,
  })

  candidates.setCollection(collectionId, repairedCollection)

  const usesSameCredentials =
    !bestCandidate || bestCandidate.isUsingSameSourceCredentials

  if (!usesSameCredentials) {
    ctx.syncReport.collectionHasDifferentLink(collectionId)
  }

  return { collectionId, usesSameCredentials }
}
