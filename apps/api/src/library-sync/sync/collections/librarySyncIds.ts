import { Logger } from "@nestjs/common"
import { waitForAll } from "@oboku/shared"
import type nano from "nano"
import { atomicUpdate, find } from "../../../couch/dbHelpers.js"
import type { Context } from "../types.js"

const logger = new Logger("sync/librarySyncIds")

type LibrarySyncWriteContext = Pick<Context, "dataSourceId"> & {
  db: Pick<nano.DocumentScope<unknown>, "find" | "get" | "insert">
}

export const addLibrarySyncToCollection = (
  { db, dataSourceId }: LibrarySyncWriteContext,
  collectionId: string,
) =>
  atomicUpdate(
    db,
    "obokucollection",
    collectionId,
    function withLibrarySync(old) {
      const librarySyncIds = old.librarySyncIds ?? []
      const isLibrarySyncListed = librarySyncIds.includes(dataSourceId)

      if (isLibrarySyncListed) return old

      return { ...old, librarySyncIds: [...librarySyncIds, dataSourceId] }
    },
  )

/**
 * Removes the library sync from each collection that lists it but that its
 * run did not sync. Call it only once a run has synced every item.
 */
export const removeLibrarySyncFromUnsyncedCollections = async (
  { db, dataSourceId }: LibrarySyncWriteContext,
  syncedCollectionIds: ReadonlySet<string>,
) => {
  const collectionsListingLibrarySync = await find(db, "obokucollection", {
    selector: { librarySyncIds: { $elemMatch: { $eq: dataSourceId } } },
  })
  const unsyncedCollections = collectionsListingLibrarySync.filter(
    ({ _id }) => !syncedCollectionIds.has(_id),
  )

  logger.log(
    `${dataSourceId} no longer covers ${unsyncedCollections.length} collections`,
  )

  await waitForAll(
    unsyncedCollections.map(function removeLibrarySync({ _id }) {
      return atomicUpdate(
        db,
        "obokucollection",
        _id,
        function withoutLibrarySync(old) {
          return {
            ...old,
            librarySyncIds: (old.librarySyncIds ?? []).filter(
              (id) => id !== dataSourceId,
            ),
          }
        },
      )
    }),
  )
}
