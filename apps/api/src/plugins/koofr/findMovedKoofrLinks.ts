import {
  getKoofrFileInfo,
  groupBy,
  KoofrApiError,
  type KoofrCredentials,
  type KoofrLinkData,
  type LinkDocTypeForSource,
  toKoofrLinkLocation,
  toKoofrLocationKey,
  toKoofrLooseLocationKey,
} from "@oboku/shared"
import type createNano from "nano"
import { find } from "../../couch/dbHelpers.js"
import { findLinksOfLiveBooks } from "../../library-sync/sync/books/findLinksOfLiveBooks.js"
import type { MovedLink, SyncListing } from "../types.js"

const toLocationKey = (linkData: Pick<KoofrLinkData, "mountId" | "filePath">) =>
  toKoofrLocationKey(toKoofrLinkLocation(linkData))

/** Koofr answers 404 for a missing file, and 403 for a place the account no longer has. */
const isMissingFromKoofr = (error: unknown) =>
  error instanceof KoofrApiError &&
  (error.status === 404 || error.status === 403)

/**
 * The connector's book files whose file moved or was renamed since the last
 * sync, found by the MD5 of their file. An MD5 moves a book file only when it
 * names exactly one book file that is gone and exactly one file of
 * `bookFiles` that has none: two copies of a file share their MD5. A book
 * file is gone when `files` no longer holds its path, and either holds it in
 * another case or Koofr no longer finds it or its place.
 *
 * @throws `KoofrApiError` when Koofr fails for another reason than a missing
 * file or place.
 */
export const findMovedKoofrLinks = async ({
  files,
  bookFiles,
  connectorId,
  credentials,
  db,
}: SyncListing<"koofr"> & {
  connectorId: string
  credentials: KoofrCredentials
  db: createNano.DocumentScope<unknown>
}): Promise<MovedLink<"koofr">[]> => {
  const links = await findLinksOfLiveBooks(
    db,
    await find<"link", LinkDocTypeForSource<"koofr">>(db, "link", {
      selector: { type: "koofr", data: { connectorId } },
    }),
  )
  const linkedKeys = new Set(links.map(({ data }) => toLocationKey(data)))
  const listedKeys = new Set(
    files.map(({ linkData }) => toLocationKey(linkData)),
  )
  const listedLooseKeys = new Set([...listedKeys].map(toKoofrLooseLocationKey))
  const filesWithoutBookFile = bookFiles.flatMap(function toHashedFile(file) {
    const { hash } = file.linkData
    const hasBookFile = linkedKeys.has(toLocationKey(file.linkData))

    return hash === undefined || hasBookFile ? [] : [{ hash, file }]
  })

  const isGone = async (link: LinkDocTypeForSource<"koofr">) => {
    const looseKey = toKoofrLooseLocationKey(toLocationKey(link.data))
    const isRenamedByCaseOnly = listedLooseKeys.has(looseKey)

    if (isRenamedByCaseOnly) return true

    return getKoofrFileInfo(credentials, toKoofrLinkLocation(link.data)).then(
      function isFound() {
        return false
      },
      function isMissing(error: unknown) {
        if (isMissingFromKoofr(error)) return true

        throw error
      },
    )
  }

  const movedLinks = await Promise.all(
    Object.entries(groupBy(filesWithoutBookFile, ({ hash }) => hash)).map(
      async function findMovedLink([hash, [newFile, ...otherNewFiles]]) {
        if (!newFile || otherNewFiles.length > 0) return []

        const unlistedLinks = links.filter(function isUnlistedWithHash({
          data,
        }) {
          return data.hash === hash && !listedKeys.has(toLocationKey(data))
        })
        const goneLinks = (
          await Promise.all(
            unlistedLinks.map(async function keepIfGone(link) {
              return (await isGone(link)) ? [link] : []
            }),
          )
        ).flat()
        const [goneLink, ...otherGoneLinks] = goneLinks

        if (!goneLink || otherGoneLinks.length > 0) return []

        return [{ link: goneLink, linkData: newFile.file.linkData }]
      },
    ),
  )

  return movedLinks.flat()
}
