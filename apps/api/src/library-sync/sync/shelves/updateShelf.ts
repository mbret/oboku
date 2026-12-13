import { type ShelfDocType, directives } from "@oboku/shared"
import type { Context } from "../types.js"
import type { SynchronizeAbleItem } from "../../../integrations/plugins/types.js"
import { Logger } from "@nestjs/common"
import { atomicUpdate } from "../../../couch/dbHelpers.js"
import { updateShelfLinkData } from "../linkData.js"

const logger = new Logger("sync/updateShelf")

export const updateShelf = async ({
  shelf,
  item,
  ctx,
}: {
  ctx: Context
  shelf: Pick<ShelfDocType, "_id" | "syncAt" | "linkData">
  item: SynchronizeAbleItem
}) => {
  const { name, modifiedAt } = item
  const directiveValues = directives.extractDirectivesFromName(name)
  const itemModifiedAt = new Date(modifiedAt)

  const lastSyncAt = shelf.syncAt ? new Date(shelf.syncAt) : undefined

  if (!lastSyncAt || lastSyncAt.getTime() < itemModifiedAt.getTime()) {
    const linkMetadata = {
      type: "link" as const,
      title: name,
    }

    logger.log(
      `${name} modified date ${itemModifiedAt.toISOString()} is older than last synced date or not synced yet`,
    )

    await atomicUpdate(ctx.db, "obokucollection", shelf._id, (old) => {
      const listWithoutLink =
        old.metadata?.filter((entry) => entry.type !== "link") ?? []

      return {
        ...old,
        syncAt: new Date().toISOString(),
        linkType: ctx.sourceType,
        type: directiveValues.series
          ? ("series" as const)
          : ("shelve" as const),
        metadata: [...listWithoutLink, linkMetadata],
      }
    })

    ctx.syncReport.updateShelf(shelf._id)
  }

  await updateShelfLinkData(ctx, shelf, item.linkData)
}
