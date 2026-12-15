import { posix } from "node:path"
import type { LinkDocTypeForSource } from "@oboku/shared"
import type createNano from "nano"
import { find } from "../../couch/dbHelpers.js"
import { toRemoteRequestKind } from "../../http/remoteRequestError.js"
import {
  findMovedLinksByFingerprint,
  toFileFactsFingerprint,
} from "../plugins/findMovedLinksByFingerprint.js"
import type { SynologyRequestSession } from "../synology/dsmRequests.js"
import type { MovedLink, SyncListing } from "../plugins/types.js"
import { getSynologyFileStationItem } from "./client.js"

/**
 * The connector's book files whose file moved or was renamed since the last
 * sync, found by the size, last-modified date and extension of their file. A
 * book file is gone when its path is in a folder of the library sync, which
 * the listing covers whole, or when DSM cannot read it.
 *
 * @throws the `RemoteRequestError` of the request when DSM fails for another
 * reason than an item it cannot read.
 */
export const findMovedSynologyFileStationLinks = async ({
  files,
  bookFiles,
  connectorId,
  pickedPaths,
  session,
  db,
}: SyncListing<"synology-file-station"> & {
  connectorId: string
  /** The paths of the files and folders that the library sync covers. */
  pickedPaths: ReadonlyArray<string>
  session: SynologyRequestSession
  db: createNano.DocumentScope<unknown>
}): Promise<MovedLink<"synology-file-station">[]> => {
  const pickedFolders = pickedPaths.map((path) => posix.join(path, "/"))

  return findMovedLinksByFingerprint({
    db,
    links: await find<"link", LinkDocTypeForSource<"synology-file-station">>(
      db,
      "link",
      { selector: { type: "synology-file-station", data: { connectorId } } },
    ),
    files,
    bookFiles,
    toFingerprint: toFileFactsFingerprint,
    toPathKey: ({ filePath }) => filePath,
    isGone: async function isGoneFromNas(link) {
      const isInPickedFolder = pickedFolders.some((folder) =>
        link.data.filePath.startsWith(folder),
      )

      if (isInPickedFolder) return true

      return getSynologyFileStationItem({
        path: link.data.filePath,
        session,
      }).then(
        function isFound() {
          return false
        },
        function isMissing(error: unknown) {
          const isNotFound = toRemoteRequestKind(error) === "not-found"

          if (isNotFound) return true

          throw error
        },
      )
    },
  })
}
