import { repairShelfBooks } from "./repairShelfBooks.js"
import type { Context } from "../types.js"
import { addNewShelf } from "./addNewShelf.js"
import { updateShelf } from "./updateShelf.js"
import { addLibrarySyncToShelf } from "./librarySyncIds.js"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import { Logger } from "@nestjs/common"

const logger = new Logger("sync/registerOrUpdateShelf")

export type SyncedShelf = {
  shelfId: string
  /**
   * Whether the shelf uses the credentials of the current library sync,
   * which a metadata refresh needs to read its source.
   */
  usesSameCredentials: boolean
}

export const syncShelf = async ({
  item,
  ctx,
}: {
  ctx: Context
  item: SynchronizeAbleItem
}): Promise<SyncedShelf> => {
  /**
   * Try to get existing shelf by same resource id and link data.
   * Prefer the one that uses the current library sync's credentials so metadata
   * refresh can run correctly.
   */
  const { shelves } = await ctx.plugin.getShelfCandidatesForItem(item, ctx)
  const bestCandidate =
    shelves.find((c) => c.isUsingSameSourceCredentials) ?? shelves[0]

  if (bestCandidate) {
    logger.log(
      `Found an existing shelf for ${bestCandidate._id}. Created at ${bestCandidate.createdAt} and last synced at ${bestCandidate.syncAt}`,
    )

    await updateShelf({
      shelf: bestCandidate,
      ctx,
      item,
    })

    await addLibrarySyncToShelf(ctx, bestCandidate)
  }

  const shelfId =
    bestCandidate?._id ??
    (await addNewShelf({
      ctx,
      name: item.name,
      linkData: item.linkData,
      linkType: ctx.sourceType,
    }))

  await repairShelfBooks({
    shelfId,
    ctx,
  })

  const usesSameCredentials =
    !bestCandidate || bestCandidate.isUsingSameSourceCredentials

  if (!usesSameCredentials) {
    ctx.syncReport.shelfHasDifferentLink(shelfId)
  }

  return { shelfId, usesSameCredentials }
}
