import { isDeepStrictEqual } from "node:util"
import type { CollectionDocType, LinkData, LinkDocType } from "@oboku/shared"
import { atomicUpdate } from "../../couch/dbHelpers.js"
import type { Context } from "./types.js"

/** A field that a sync item reports as `undefined` is absent at its source, so the merge drops it. */
const toSyncedLinkData = (
  storedLinkData: object | undefined,
  syncedLinkData: object,
) =>
  Object.fromEntries(
    Object.entries({ ...storedLinkData, ...syncedLinkData }).filter(
      ([, value]) => value !== undefined,
    ),
  )

/**
 * Whether a sync item reports link data the stored copy does not hold yet.
 * Besides its identity, an item can report how to reach its resource, which
 * can change while the identity stays.
 */
const isLinkDataOutdated = (
  storedLinkData: object | undefined,
  syncedLinkData: object,
) =>
  !isDeepStrictEqual(
    toSyncedLinkData(storedLinkData, syncedLinkData),
    storedLinkData,
  )

/**
 * `link` is the copy the sync matched. The write checks the stored copy
 * again, because another item of the same run can sync the link in the
 * meantime.
 */
export const updateLinkData = async (
  { db, syncReport }: Pick<Context, "db" | "syncReport">,
  link: Pick<LinkDocType, "_id" | "data">,
  syncedLinkData: LinkData,
) => {
  if (!isLinkDataOutdated(link.data, syncedLinkData)) return

  const linkUpdate = await atomicUpdate(
    db,
    "link",
    link._id,
    function withSyncedLinkData(old) {
      if (!isLinkDataOutdated(old.data, syncedLinkData)) return old

      // The sync matched the item to the link through its source's
      // identity, so both hold that source's link data. TypeScript sees the
      // link's source and the item's as two unrelated unions.
      return {
        ...old,
        data: toSyncedLinkData(old.data, syncedLinkData),
      } as LinkDocType
    },
  )
  const isLinkWritten = linkUpdate !== null

  if (isLinkWritten) syncReport.updateLink(link._id)
}

export const updateCollectionLinkData = async (
  { db, syncReport }: Pick<Context, "db" | "syncReport">,
  collection: Pick<CollectionDocType, "_id" | "linkData">,
  syncedLinkData: LinkData,
) => {
  if (!isLinkDataOutdated(collection.linkData, syncedLinkData)) return

  await atomicUpdate(
    db,
    "obokucollection",
    collection._id,
    function withSyncedCollectionLinkData(old) {
      return {
        ...old,
        linkData: toSyncedLinkData(old.linkData, syncedLinkData),
      }
    },
  )

  syncReport.updateCollection(collection._id)
}
