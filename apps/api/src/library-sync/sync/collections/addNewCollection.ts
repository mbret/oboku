import { Logger } from "@nestjs/common"
import {
  CollectionDocType,
  SourceType,
  directives,
  LinkDataForSource,
} from "@oboku/shared"
import type { Context } from "../types.js"
import { insert } from "../../../couch/dbHelpers.js"

const logger = new Logger("sync/addNewCollection")

export const addNewCollection = async <T extends SourceType>({
  name,
  linkData,
  linkType,
  ctx,
}: {
  ctx: Context
  name: string
  linkData: LinkDataForSource<T>
  linkType: T
}) => {
  const directiveValues = directives.extractDirectivesFromName(name)

  const linkMetadata = {
    type: "link" as const,
    title: name,
  }

  logger.log(
    `registerOrUpdateCollection ${name} does not exist yet and will be created`,
  )

  /**
   * Otherwise we just create a new collection with this resource id
   * Note that there could be another collection with same name. But since it
   * does not come from the same library sync it should still be treated as different
   */
  const collectionToAdd: Omit<
    CollectionDocType<T>,
    "_id" | "_rev" | "rx_model"
  > = {
    linkType,
    linkData,
    books: [],
    createdAt: new Date().toISOString(),
    modifiedAt: null,
    syncAt: new Date().toISOString(),
    librarySyncIds: [ctx.dataSourceId],
    type: directiveValues.series ? ("series" as const) : ("shelve" as const),
    rxdbMeta: {
      lwt: Date.now(),
    },
    metadata: [linkMetadata],
  }

  const created = await insert(ctx.db, "obokucollection", collectionToAdd)

  ctx.syncReport.addCollection({ _id: created.id, ...collectionToAdd })

  return created.id
}
