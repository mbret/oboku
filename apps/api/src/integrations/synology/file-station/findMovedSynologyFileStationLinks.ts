import { isSynologyFileStationNoSuchFileError } from "@oboku/synology"
import type { LinkDocTypeForSource } from "@oboku/shared"
import type createNano from "nano"
import { defer, firstValueFrom, shareReplay } from "rxjs"
import { find } from "../../../couch/dbHelpers.js"
import { findMovedLinksByFilePath } from "../../plugins/findMovedLinksByFingerprint.js"
import type { MovedLink, SyncListing } from "../../plugins/types.js"
import {
  type SynologyRequestSession,
  toItemReadApiError,
} from "../common/dsmRequests.js"
import { getSynologyFileStationItem } from "./client.js"

/**
 * The connector's book files whose file moved or was renamed since the last
 * sync, found by the size, last-modified date and extension of their file. A
 * book file is gone when its path is in a folder of the library sync, which
 * the listing covers whole, or when DSM answers that its path does not exist.
 * It signs in to DSM only when a book file outside the library sync needs a
 * check.
 *
 * @throws the `RemoteRequestError` of the request when DSM fails for another
 * reason than a path that does not exist.
 */
export const findMovedSynologyFileStationLinks = async ({
  files,
  bookFiles,
  connectorId,
  coveredPaths,
  openSession,
  db,
}: SyncListing<"synology-file-station"> & {
  connectorId: string
  /** The paths of the files and folders that the library sync covers. */
  coveredPaths: ReadonlyArray<string>
  openSession: () => Promise<SynologyRequestSession>
  db: createNano.DocumentScope<unknown>
}): Promise<MovedLink<"synology-file-station">[]> => {
  const session$ = defer(openSession).pipe(shareReplay(1))

  return findMovedLinksByFilePath({
    db,
    links: await find<"link", LinkDocTypeForSource<"synology-file-station">>(
      db,
      "link",
      { selector: { type: "synology-file-station", data: { connectorId } } },
    ),
    files,
    bookFiles,
    listedFolders: coveredPaths,
    isMissing: async function isMissingOnNas(filePath) {
      const session = await firstValueFrom(session$)

      return getSynologyFileStationItem({ path: filePath, session }).then(
        function isFound() {
          return false
        },
        function isMissingOrThrow(error: unknown) {
          const isNoSuchFile = isSynologyFileStationNoSuchFileError(
            toItemReadApiError(error),
          )

          if (isNoSuchFile) return true

          throw error
        },
      )
    },
  })
}
