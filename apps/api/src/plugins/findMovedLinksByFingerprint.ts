import { directives, groupBy, type LinkDocType } from "@oboku/shared"
import type createNano from "nano"
import { from, lastValueFrom, mergeMap, toArray } from "rxjs"
import { findLinksOfLiveBooks } from "../library-sync/sync/books/findLinksOfLiveBooks.js"

/** A folder move asks the source about every book file in it: a small server fails a burst. */
const GONE_CHECK_CONCURRENCY = 4

type BookFileData = { filePath: string }

type ListedFile<TLinkData> = { linkData: TLinkData }

const toNameWithoutDirectives = ({ filePath }: BookFileData) =>
  directives.removeDirectiveFromString(
    filePath.slice(filePath.lastIndexOf("/") + 1),
  )

/** The pair of `goneLinks` and `newFiles` when each holds exactly one. */
const toOnlyPair = <TLink, TLinkData>(
  goneLinks: ReadonlyArray<TLink>,
  newFiles: ReadonlyArray<TLinkData>,
) => {
  const [goneLink, ...otherGoneLinks] = goneLinks
  const [newFile, ...otherNewFiles] = newFiles
  const isOneOfEach = otherGoneLinks.length === 0 && otherNewFiles.length === 0

  return goneLink && newFile && isOneOfEach
    ? [{ link: goneLink, linkData: newFile }]
    : []
}

/**
 * Pairs the gone book files and the new files that share one fingerprint.
 * One of each is a move. With more on either side, a gone book file and a
 * new file are a move when they are the only ones with their name, without
 * directives.
 */
const pairMovedLinks = <
  TLinkData extends BookFileData,
  TLink extends { data: TLinkData },
>(
  goneLinks: ReadonlyArray<TLink>,
  newFiles: ReadonlyArray<TLinkData>,
) => {
  const onlyPair = toOnlyPair(goneLinks, newFiles)

  if (onlyPair.length > 0) return onlyPair

  const newFilesByName = groupBy(newFiles, toNameWithoutDirectives)

  return Object.entries(
    groupBy(goneLinks, ({ data }) => toNameWithoutDirectives(data)),
  ).flatMap(function toMovedLinkOfName([name, goneLinksOfName]) {
    return toOnlyPair(goneLinksOfName, newFilesByName[name] ?? [])
  })
}

/**
 * The book files of `links` whose file moved or was renamed since the last
 * sync, each with the link data of its file in `bookFiles`. A book file is
 * gone when `files` no longer holds its path, and either holds it in another
 * letter case or `isGone` confirms it. It moved when it shares its
 * fingerprint with a file of `bookFiles` that has no book file, as
 * `pairMovedLinks` pairs them.
 *
 * @param toFingerprint what a move keeps of a file, none when the source
 * gave too little to tell.
 */
export const findMovedLinksByFingerprint = async <
  TLinkData extends BookFileData,
  TLink extends Pick<LinkDocType, "book"> & { data: TLinkData },
>({
  db,
  links,
  files,
  bookFiles,
  toFingerprint,
  toPathKey,
  isGone,
}: {
  db: Pick<createNano.DocumentScope<unknown>, "fetchRevs">
  links: ReadonlyArray<TLink>
  /** Every file the listing holds, those the sync ignores too. */
  files: ReadonlyArray<ListedFile<TLinkData>>
  /** The files the sync makes books of. */
  bookFiles: ReadonlyArray<ListedFile<TLinkData>>
  toFingerprint: (linkData: TLinkData) => string | undefined
  toPathKey: (linkData: TLinkData) => string
  isGone: (link: TLink) => Promise<boolean>
}) => {
  const liveLinks = await findLinksOfLiveBooks(db, links)
  const linkedKeys = new Set(liveLinks.map(({ data }) => toPathKey(data)))
  const listedKeys = new Set(files.map(({ linkData }) => toPathKey(linkData)))
  const listedKeysInAnyCase = new Set(
    [...listedKeys].map((key) => key.toLowerCase()),
  )
  const newFilesByFingerprint = groupBy(
    bookFiles.flatMap(function toFingerprintedNewFile({ linkData }) {
      const fingerprint = toFingerprint(linkData)
      const hasBookFile = linkedKeys.has(toPathKey(linkData))

      return fingerprint === undefined || hasBookFile
        ? []
        : [{ fingerprint, linkData }]
    }),
    ({ fingerprint }) => fingerprint,
  )
  const candidateLinks = liveLinks.flatMap(function toCandidateLink(link) {
    const fingerprint = toFingerprint(link.data)
    const isListed = listedKeys.has(toPathKey(link.data))

    return fingerprint === undefined ||
      isListed ||
      !newFilesByFingerprint[fingerprint]
      ? []
      : [{ fingerprint, link }]
  })
  const goneLinks = await lastValueFrom(
    from(candidateLinks).pipe(
      mergeMap(async function keepIfGone(candidate) {
        const pathKey = toPathKey(candidate.link.data)
        const isListedInAnotherCase = listedKeysInAnyCase.has(
          pathKey.toLowerCase(),
        )

        return isListedInAnotherCase || (await isGone(candidate.link))
          ? [candidate]
          : []
      }, GONE_CHECK_CONCURRENCY),
      toArray(),
    ),
  )
  const goneLinksByFingerprint = groupBy(
    goneLinks.flat(),
    ({ fingerprint }) => fingerprint,
  )

  return Object.entries(newFilesByFingerprint).flatMap(
    function toMovedLinksOfFingerprint([fingerprint, newFiles]) {
      return pairMovedLinks(
        (goneLinksByFingerprint[fingerprint] ?? []).map(({ link }) => link),
        newFiles.map(({ linkData }) => linkData),
      )
    },
  )
}
