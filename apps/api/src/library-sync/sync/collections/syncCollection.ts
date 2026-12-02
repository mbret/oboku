import { repairCollectionBooks } from "./repairCollectionBooks.js"
import type { Context } from "../types.js"
import { addNewCollection } from "./addNewCollection.js"
import { updateCollection } from "./updateCollection.js"
import { addLibrarySyncToCollection } from "./librarySyncIds.js"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import { Logger } from "@nestjs/common"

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
}: {
  ctx: Context
  item: SynchronizeAbleItem
}): Promise<SyncedCollection> => {
  /**
   * Try to get existing collection by same resource id and link data.
   * Prefer the one that uses the current library sync's credentials so metadata
   * refresh can run correctly.
   */
  const { collections } = await ctx.plugin.getCollectionCandidatesForItem(
    item,
    ctx,
  )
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

    const isLibrarySyncListed = !!bestCandidate.librarySyncIds?.includes(
      ctx.dataSourceId,
    )

    if (!isLibrarySyncListed) {
      await addLibrarySyncToCollection(ctx, bestCandidate._id)
    }
  }

  const collectionId =
    bestCandidate?._id ??
    (await addNewCollection({
      ctx,
      name: item.name,
      linkData: item.linkData,
      linkType: ctx.sourceType,
    }))

  await repairCollectionBooks({
    collectionId,
    ctx,
  })

  const usesSameCredentials =
    !bestCandidate || bestCandidate.isUsingSameSourceCredentials

  if (!usesSameCredentials) {
    ctx.syncReport.collectionHasDifferentLink(collectionId)
  }

  return { collectionId, usesSameCredentials }
}
