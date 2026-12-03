import { isDeepStrictEqual } from "node:util"
import type { CollectionDocType, LinkData, LinkDocType } from "@oboku/shared"
import { atomicUpdate } from "../../couch/dbHelpers.js"
import type { Context } from "./types.js"

/**
 * The stored link data with what a sync item reports merged in. A field the
 * item reports as `undefined` is absent at its source, so the result drops it.
 */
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

export const updateLinkData = async (
  { db, syncReport }: Pick<Context, "db" | "syncReport">,
  link: LinkDocType,
  syncedLinkData: LinkData,
) => {
  if (!isLinkDataOutdated(link.data, syncedLinkData)) return

  await atomicUpdate(db, "link", link._id, function withSyncedLinkData(old) {
    // The sync matched the item to the link through its source's
    // identity, so both hold that source's link data. TypeScript sees the
    // link's source and the item's as two unrelated unions.
    return {
      ...old,
      data: toSyncedLinkData(old.data, syncedLinkData),
    } as LinkDocType
  })

  syncReport.updateLink(link._id)
}

export const updateCollectionLinkData = async (
  { db, syncReport }: Pick<Context, "db" | "syncReport">,
  collection: CollectionDocType,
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
