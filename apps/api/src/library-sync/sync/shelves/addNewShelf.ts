import { Logger } from "@nestjs/common"
import {
  ShelfDocType,
  SourceType,
  directives,
  LinkDataForSource,
} from "@oboku/shared"
import type { Context } from "../types.js"
import { insert } from "../../../couch/dbHelpers.js"

const logger = new Logger("sync/addNewShelf")

export const addNewShelf = async <T extends SourceType>({
  name,
  directives: storedDirectives,
  linkData,
  linkType,
  ctx,
}: {
  ctx: Context
  name: string
  /** The directives that the library sync stores for the folder. */
  directives: ReadonlyArray<string> | undefined
  linkData: LinkDataForSource<T>
  linkType: T
}) => {
  const directiveValues = directives.extractDirectivesOfItem({
    name,
    directives: storedDirectives,
  })

  const linkMetadata = {
    type: "link" as const,
    title: name,
  }

  logger.log(`${name} does not exist yet and will be created`)

  /**
   * Otherwise we just create a new shelf with this resource id
   * Note that there could be another shelf with same name. But since it
   * does not come from the same library sync it should still be treated as different
   */
  const shelfToAdd: Omit<ShelfDocType<T>, "_id" | "_rev" | "rx_model"> = {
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

  const created = await insert(ctx.db, "obokucollection", shelfToAdd)

  ctx.syncReport.addShelf({ _id: created.id, ...shelfToAdd })

  return created.id
}
