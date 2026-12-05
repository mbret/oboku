import { repairShelfBooks } from "./repairShelfBooks.js"
import type { Context } from "../types.js"
import { addNewShelf } from "./addNewShelf.js"
import { updateShelf } from "./updateShelf.js"
import { addLibrarySyncToShelf } from "./librarySyncIds.js"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import { Logger } from "@nestjs/common"
import type { SyncCandidates } from "../candidates.js"
import { fetchDocumentStates } from "../../../couch/fetchDocumentStates.js"

const logger = new Logger("sync/syncShelf")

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
  candidates,
}: {
  ctx: Context
  item: SynchronizeAbleItem
  candidates: Pick<SyncCandidates, "findShelves" | "setShelf">
}): Promise<SyncedShelf> => {
  /**
   * Try to get existing shelf by same resource id and link data.
   * Prefer the one that uses the current library sync's credentials so metadata
   * refresh can run correctly.
   */
  const shelfIdentity = ctx.plugin.toShelfIdentity(item, ctx)
  const matchingShelves = candidates.findShelves(shelfIdentity)
  const { liveIds } = await fetchDocumentStates(
    ctx.db,
    matchingShelves.map(({ _id }) => _id),
  )
  const shelves = matchingShelves.filter(({ _id }) => liveIds.has(_id))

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

  const repairedShelf = await repairShelfBooks({
    shelfId,
    ctx,
  })

  if (repairedShelf) candidates.setShelf(repairedShelf)

  const usesSameCredentials =
    !bestCandidate || bestCandidate.isUsingSameSourceCredentials

  if (!usesSameCredentials) {
    ctx.syncReport.shelfHasDifferentLink(shelfId)
  }

  return { shelfId, usesSameCredentials }
}
