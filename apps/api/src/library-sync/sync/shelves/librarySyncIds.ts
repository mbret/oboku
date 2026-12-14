import { Logger } from "@nestjs/common"
import { type ShelfDocType, waitForAll } from "@oboku/shared"
import { atomicUpdate, find } from "../../../couch/dbHelpers.js"
import { isCouchNotFound } from "../../../couch/couchRequestError.js"
import type { Context } from "../types.js"

const logger = new Logger("sync/librarySyncIds")

const isListing = (
  { librarySyncIds }: Pick<ShelfDocType, "librarySyncIds">,
  librarySyncId: string,
) => !!librarySyncIds?.includes(librarySyncId)

/**
 * `shelf` is the copy the sync matched. The write checks the stored
 * copy again, because another item of the same run can add the library sync
 * in the meantime.
 */
export const addLibrarySyncToShelf = async (
  { db, dataSourceId }: Pick<Context, "db" | "dataSourceId">,
  shelf: Pick<ShelfDocType, "_id" | "librarySyncIds">,
) => {
  if (isListing(shelf, dataSourceId)) return

  await atomicUpdate(
    db,
    "obokucollection",
    shelf._id,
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
export const removeLibrarySyncFromUnsyncedShelves = async (
  { db, dataSourceId }: Pick<Context, "db" | "dataSourceId">,
  syncedShelfIds: ReadonlySet<string>,
) => {
  const shelvesListingLibrarySync = await find(db, "obokucollection", {
    selector: { librarySyncIds: { $elemMatch: { $eq: dataSourceId } } },
    fields: ["_id"],
  })
  const unsyncedShelves = shelvesListingLibrarySync.filter(
    ({ _id }) => !syncedShelfIds.has(_id),
  )

  logger.log(
    `${dataSourceId} no longer covers ${unsyncedShelves.length} shelves`,
  )

  await waitForAll(
    unsyncedShelves.map(async function removeLibrarySync({ _id }) {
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
        const wasShelfRemoved = isCouchNotFound(error)

        if (!wasShelfRemoved) throw error
      }
    }),
  )
}
