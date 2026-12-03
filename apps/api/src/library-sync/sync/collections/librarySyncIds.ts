import { Logger } from "@nestjs/common"
import { type CollectionDocType, waitForAll } from "@oboku/shared"
import {
  atomicUpdate,
  find,
  isCouchNotFound,
} from "../../../couch/dbHelpers.js"
import type { Context } from "../types.js"

const logger = new Logger("sync/librarySyncIds")

const isListing = (
  { librarySyncIds }: Pick<CollectionDocType, "librarySyncIds">,
  librarySyncId: string,
) => !!librarySyncIds?.includes(librarySyncId)

/**
 * `collection` is the copy the sync matched. The write checks the stored
 * copy again, because another item of the same run can add the library sync
 * in the meantime.
 */
export const addLibrarySyncToCollection = async (
  { db, dataSourceId }: Pick<Context, "db" | "dataSourceId">,
  collection: Pick<CollectionDocType, "_id" | "librarySyncIds">,
) => {
  if (isListing(collection, dataSourceId)) return

  await atomicUpdate(
    db,
    "obokucollection",
    collection._id,
    function withLibrarySync(old) {
      if (isListing(old, dataSourceId)) return old

      return {
        ...old,
        librarySyncIds: [...(old.librarySyncIds ?? []), dataSourceId],
      }
    },
  )
}

/** Call it only once a run has synced every item. */
export const removeLibrarySyncFromUnsyncedCollections = async (
  { db, dataSourceId }: Pick<Context, "db" | "dataSourceId">,
  syncedCollectionIds: ReadonlySet<string>,
) => {
  const collectionsListingLibrarySync = await find(db, "obokucollection", {
    selector: { librarySyncIds: { $elemMatch: { $eq: dataSourceId } } },
    fields: ["_id"],
  })
  const unsyncedCollections = collectionsListingLibrarySync.filter(
    ({ _id }) => !syncedCollectionIds.has(_id),
  )

  logger.log(
    `${dataSourceId} no longer covers ${unsyncedCollections.length} collections`,
  )

  await waitForAll(
    unsyncedCollections.map(async function removeLibrarySync({ _id }) {
      try {
        await atomicUpdate(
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
      } catch (error) {
        const wasCollectionRemoved = isCouchNotFound(error)

        if (!wasCollectionRemoved) throw error
      }
    }),
  )
}
