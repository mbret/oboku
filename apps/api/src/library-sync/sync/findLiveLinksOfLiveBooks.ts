import type { LinkDocType } from "@oboku/shared"
import type nano from "nano"
import { fetchDocumentStates } from "../../couch/fetchDocumentStates.js"

/**
 * Resolves with the links the sync may use. It changes no link. A book that
 * CouchDB never received is not live. A device can delete a link or its book
 * after the sync reads them.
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

  return links.filter(function isLiveLinkOfLiveBook(link): link is TLink & {
    book: string
  } {
    return liveIds.has(link._id) && link.book !== null && liveIds.has(link.book)
  })
}
