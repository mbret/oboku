import { posix } from "node:path"
import { directives, type LinkDocType } from "@oboku/shared"
import type createNano from "nano"
import { from, lastValueFrom, mergeMap, toArray } from "rxjs"
import { findLiveLinksOfLiveBooks } from "../../library-sync/sync/findLiveLinksOfLiveBooks.js"

/** A folder move asks the source about every book file in it: a small server fails a burst. */
const GONE_CHECK_CONCURRENCY = 4

type BookFileData = { filePath: string }

type BookFileFacts = BookFileData & {
  fileSize?: number
  fileModifiedAt?: string
}

/**
 * The fingerprint of a file at a source that defines no content hash: its
 * size, last-modified date and extension. None unless the source stated both
 * the size and the date.
 */
export const toFileFactsFingerprint = ({
  filePath,
  fileSize,
  fileModifiedAt,
}: BookFileFacts) =>
  fileSize === undefined || fileModifiedAt === undefined
    ? undefined
    : [fileSize, fileModifiedAt, posix.extname(filePath).toLowerCase()].join(
        " ",
      )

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

  const newFilesByName = Map.groupBy(newFiles, toNameWithoutDirectives)
  const goneLinksByName = Map.groupBy(goneLinks, ({ data }) =>
    toNameWithoutDirectives(data),
  )

  return [...goneLinksByName].flatMap(function toMovedLinkOfName([
    name,
    goneLinksOfName,
  ]) {
    return toOnlyPair(goneLinksOfName, newFilesByName.get(name) ?? [])
  })
}

/**
 * The book files of `links` whose file moved or was renamed since the last
 * sync, each with the link data of its file in `bookFiles`. A book file is
 * gone when `files` no longer holds its path and `isGone` confirms it. It
 * moved when it shares its
 * fingerprint with a file of `bookFiles` that has no book file, as
 * `pairMovedLinks` pairs them.
 *
 * @param toFingerprint what a move keeps of a file, none when the source
 * gave too little to tell.
 */
export const findMovedLinksByFingerprint = async <
  TLinkData extends BookFileData,
  TLink extends Pick<LinkDocType, "_id" | "book"> & { data: TLinkData },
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
  const liveLinks = await findLiveLinksOfLiveBooks(db, links)
  const linkedKeys = new Set(liveLinks.map(({ data }) => toPathKey(data)))
  const listedKeys = new Set(files.map(({ linkData }) => toPathKey(linkData)))
  const newFilesByFingerprint = Map.groupBy(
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
    const sharesFingerprintWithNewFile =
      fingerprint !== undefined && newFilesByFingerprint.has(fingerprint)

    return isListed || !sharesFingerprintWithNewFile
      ? []
      : [{ fingerprint, link }]
  })
  const goneLinks = await lastValueFrom(
    from(candidateLinks).pipe(
      mergeMap(async function keepIfGone(candidate) {
        return (await isGone(candidate.link)) ? [candidate] : []
      }, GONE_CHECK_CONCURRENCY),
      toArray(),
    ),
  )
  const goneLinksByFingerprint = Map.groupBy(
    goneLinks.flat(),
    ({ fingerprint }) => fingerprint,
  )

  return [...newFilesByFingerprint].flatMap(function toMovedLinksOfFingerprint([
    fingerprint,
    newFiles,
  ]) {
    return pairMovedLinks(
      (goneLinksByFingerprint.get(fingerprint) ?? []).map(({ link }) => link),
      newFiles.map(({ linkData }) => linkData),
    )
  })
}

/**
 * `findMovedLinksByFingerprint` for a source that names a file by its path and
 * states its size and last-modified date. A book file is gone when its path is
 * in one of `listedFolders`, which the listing covers whole, or when
 * `isMissing` finds that the source no longer has its path.
 */
export const findMovedLinksByFilePath = <
  TLinkData extends BookFileFacts,
  TLink extends Pick<LinkDocType, "_id" | "book"> & { data: TLinkData },
>({
  listedFolders,
  isMissing,
  ...listing
}: Omit<
  Parameters<typeof findMovedLinksByFingerprint<TLinkData, TLink>>[0],
  "toFingerprint" | "toPathKey" | "isGone"
> & {
  listedFolders: ReadonlyArray<string>
  isMissing: (filePath: string) => Promise<boolean>
}) => {
  const listedFolderPrefixes = listedFolders.map((folder) =>
    posix.join(folder, "/"),
  )

  return findMovedLinksByFingerprint({
    ...listing,
    toFingerprint: toFileFactsFingerprint,
    toPathKey: ({ filePath }) => filePath,
    isGone: async function isGoneFromSource({ data: { filePath } }) {
      const isInListedFolder = listedFolderPrefixes.some((folder) =>
        filePath.startsWith(folder),
      )

      return isInListedFolder || isMissing(filePath)
    },
  })
}
