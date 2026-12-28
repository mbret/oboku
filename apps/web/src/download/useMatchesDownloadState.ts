import type { DownloadStateFilter } from "./states"
import { selectStoredBookIds, useStoredDownloads } from "./useStoredDownloads"

function matchesAnyDownloadState() {
  return true
}

/**
 * A predicate on book ids for `downloadState`, or `undefined` while the
 * downloaded books load.
 */
export function useMatchesDownloadState(
  downloadState: DownloadStateFilter | undefined,
) {
  const { data: downloadedBookIds } = useStoredDownloads(selectStoredBookIds)

  if (downloadState === undefined) return matchesAnyDownloadState

  if (downloadedBookIds === undefined) return undefined

  const downloadedBookIdSet = new Set(downloadedBookIds)
  const keepsDownloadedBooks = downloadState === "downloaded"

  return function matchesDownloadState(bookId: string) {
    return downloadedBookIdSet.has(bookId) === keepsDownloadedBooks
  }
}
