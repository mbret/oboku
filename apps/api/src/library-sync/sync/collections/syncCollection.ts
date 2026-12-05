import { repairCollectionBooks } from "./repairCollectionBooks.js"
import type { Context } from "../types.js"
import { addNewCollection } from "./addNewCollection.js"
import { updateCollection } from "./updateCollection.js"
import { addLibrarySyncToCollection } from "./librarySyncIds.js"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import { Logger } from "@nestjs/common"
import type { SyncCandidates } from "../candidates.js"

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
  const collectionIdentity = ctx.plugin.toCollectionIdentity(item, ctx)
  const [collectionMatch] = await candidates.findCollections([
    collectionIdentity,
  ])
  const existingCollection = collectionMatch?.collection

  if (existingCollection) {
    logger.log(
      `Found an existing collection for ${existingCollection._id}. Created at ${existingCollection.createdAt} and last synced at ${existingCollection.syncAt}`,
    )

    await updateCollection({
      collection: existingCollection,
      ctx,
      item,
    })

    await addLibrarySyncToCollection(ctx, existingCollection)
  }

  const collectionId =
    existingCollection?._id ??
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

  if (repairedCollection) candidates.setCollection(repairedCollection)

  const usesSameCredentials =
    collectionMatch?.isUsingSameSourceCredentials ?? true

  if (!usesSameCredentials) {
    ctx.syncReport.collectionHasDifferentLink(collectionId)
  }

  return { collectionId, usesSameCredentials }
}
