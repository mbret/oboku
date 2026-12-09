import { repairShelfBooks } from "./repairShelfBooks.js"
import type { Context } from "../types.js"
import { addNewShelf } from "./addNewShelf.js"
import { updateShelf } from "./updateShelf.js"
import { addLibrarySyncToShelf } from "./librarySyncIds.js"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import { Logger } from "@nestjs/common"
import type { SyncCandidates } from "../candidates.js"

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
  const shelfIdentity = ctx.plugin.toShelfIdentity(item, ctx)
  const [shelfMatch] = await candidates.findShelves([shelfIdentity])
  const existingShelf = shelfMatch?.shelf

  if (existingShelf) {
    logger.log(
      `Found an existing shelf for ${existingShelf._id}. Created at ${existingShelf.createdAt} and last synced at ${existingShelf.syncAt}`,
    )

    await updateShelf({
      shelf: existingShelf,
      ctx,
      item,
    })

    await addLibrarySyncToShelf(ctx, existingShelf)
  }

  const shelfId =
    existingShelf?._id ??
    (await addNewShelf({
      ctx,
      name: item.name,
      directives: item.directives,
      linkData: item.linkData,
      linkType: ctx.sourceType,
    }))

  const repairedShelf = await repairShelfBooks({
    shelfId,
    ctx,
  })

  if (repairedShelf) candidates.setShelf(repairedShelf)

  const usesSameCredentials = shelfMatch?.isUsingSameSourceCredentials ?? true

  if (!usesSameCredentials) {
    ctx.syncReport.shelfHasDifferentLink(shelfId)
  }

  return { shelfId, usesSameCredentials }
}
