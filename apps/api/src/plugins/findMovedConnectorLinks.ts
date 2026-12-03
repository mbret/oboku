import { directives, groupBy, type LinkDocType } from "@oboku/shared"
import type createNano from "nano"
import { findLinksOfLiveBooks } from "../library-sync/sync/books/findLinksOfLiveBooks.js"

type BookFileData = { filePath: string }

type ListedFile<TLinkData> = { linkData: TLinkData }

const toNameWithoutDirectives = ({ filePath }: BookFileData) =>
  directives.removeDirectiveFromString(
    filePath.slice(filePath.lastIndexOf("/") + 1),
  )

/**
 * Pairs the gone book files and the new files that share one fingerprint.
 * One of each is a move. With more on either side, a gone book file and a
 * new file are a move when they are the only ones with their name, without
 * directives.
 */
const pairMovedLinks = <TLinkData extends BookFileData, TLink>(
  goneLinks: ReadonlyArray<TLink & { data: TLinkData }>,
  newFiles: ReadonlyArray<TLinkData>,
) => {
  const [goneLink, ...otherGoneLinks] = goneLinks
  const [newFile, ...otherNewFiles] = newFiles
  const isOneOfEach = otherGoneLinks.length === 0 && otherNewFiles.length === 0

  if (goneLink && newFile && isOneOfEach) {
    return [{ link: goneLink, linkData: newFile }]
  }

  const newFilesByName = groupBy(newFiles, toNameWithoutDirectives)

  return Object.entries(
    groupBy(goneLinks, ({ data }) => toNameWithoutDirectives(data)),
  ).flatMap(function toMovedLinkOfName([name, goneLinksOfName]) {
    const [onlyGoneLink, ...otherGoneLinksOfName] = goneLinksOfName
    const [onlyNewFile, ...otherNewFilesOfName] = newFilesByName[name] ?? []
    const isUniquePair =
      otherGoneLinksOfName.length === 0 && otherNewFilesOfName.length === 0

    return onlyGoneLink && onlyNewFile && isUniquePair
      ? [{ link: onlyGoneLink, linkData: onlyNewFile }]
      : []
  })
}

/**
 * The connector's book files whose file moved or was renamed since the last
 * sync, each with the link data of its file in `bookFiles`. A book file is
 * gone when `files` no longer holds its location and `isGone` confirms it. It
 * moved when it shares its fingerprint with a file of `bookFiles` that has no
 * book file, as `pairMovedLinks` pairs them.
 *
 * @param toFingerprint what a move keeps of a file, none when the source
 * gave too little to tell.
 */
export const findMovedConnectorLinks = async <
  TLinkData extends BookFileData,
  TLink extends Pick<LinkDocType, "book"> & { data: TLinkData },
>({
  db,
  links,
  files,
  bookFiles,
  toFingerprint,
  toLocationKey,
  isGone,
}: {
  db: Pick<createNano.DocumentScope<unknown>, "fetchRevs">
  /** The connector's book files. */
  links: ReadonlyArray<TLink>
  /** Every file the listing holds, those the sync ignores too. */
  files: ReadonlyArray<ListedFile<TLinkData>>
  /** The files the sync makes books of. */
  bookFiles: ReadonlyArray<ListedFile<TLinkData>>
  toFingerprint: (linkData: TLinkData) => string | undefined
  toLocationKey: (linkData: TLinkData) => string
  isGone: (link: TLink) => Promise<boolean>
}) => {
  const liveLinks = await findLinksOfLiveBooks(db, links)
  const linkedKeys = new Set(liveLinks.map(({ data }) => toLocationKey(data)))
  const listedKeys = new Set(
    files.map(({ linkData }) => toLocationKey(linkData)),
  )
  const newFiles = bookFiles.flatMap(function toFingerprintedNewFile({
    linkData,
  }) {
    const fingerprint = toFingerprint(linkData)
    const hasBookFile = linkedKeys.has(toLocationKey(linkData))

    return fingerprint === undefined || hasBookFile
      ? []
      : [{ fingerprint, linkData }]
  })
  const unlistedLinks = liveLinks.flatMap(
    function toFingerprintedUnlistedLink(link) {
      const fingerprint = toFingerprint(link.data)
      const isListed = listedKeys.has(toLocationKey(link.data))

      return fingerprint === undefined || isListed
        ? []
        : [{ fingerprint, link }]
    },
  )

  const movedLinks = await Promise.all(
    Object.entries(groupBy(newFiles, ({ fingerprint }) => fingerprint)).map(
      async function findMovedLinksOfFingerprint([fingerprint, newFilesOfIt]) {
        const candidateLinks = unlistedLinks.flatMap(({ link, ...entry }) =>
          entry.fingerprint === fingerprint ? [link] : [],
        )
        const goneLinks = (
          await Promise.all(
            candidateLinks.map(async function keepIfGone(link) {
              return (await isGone(link)) ? [link] : []
            }),
          )
        ).flat()

        return pairMovedLinks(
          goneLinks,
          newFilesOfIt.map(({ linkData }) => linkData),
        )
      },
    ),
  )

  return movedLinks.flat()
}
