import type { LinkDocType } from "@oboku/shared"
import type nano from "nano"
import { fetchDocumentStates } from "../../../couch/fetchDocumentStates.js"

/**
 * Resolves with the links that CouchDB holds as live, whose book it holds as
 * live too: the links the sync may use. It changes no link. A link without a
 * book, or whose book is deleted or never reached CouchDB, is left out. So is
 * a link deleted since the sync read it.
 */
export const findLiveLinksOfLiveBooks = async <
  TLink extends Pick<LinkDocType, "_id" | "book">,
>(
  db: Pick<nano.DocumentScope<unknown>, "fetchRevs">,
  links: ReadonlyArray<TLink>,
) => {
  const { liveIds } = await fetchDocumentStates(
    db,
    links.flatMap((link) => (link.book === null ? [] : [link._id, link.book])),
  )

  return links.filter(function isLiveLinkOfLiveBook(link) {
    return liveIds.has(link._id) && link.book !== null && liveIds.has(link.book)
  })
}
