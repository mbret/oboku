import { posix } from "node:path"
import type { LinkDocTypeForSource, WebdavLinkData } from "@oboku/shared"
import type createNano from "nano"
import type { WebDAVClient } from "webdav"
import { find } from "../../couch/dbHelpers.js"
import { toAnsweredStatus } from "../../http/answeredStatus.js"
import { findMovedLinksByFingerprint } from "../findMovedLinksByFingerprint.js"
import type { MovedLink, SyncListing } from "../types.js"
import { readWebdavAnswer } from "./operations.js"

/** WebDAV defines no content hash. */
const toFingerprint = ({
  filePath,
  fileSize,
  fileModifiedAt,
}: WebdavLinkData) =>
  fileSize === undefined || fileModifiedAt === undefined
    ? undefined
    : [fileSize, fileModifiedAt, posix.extname(filePath).toLowerCase()].join(
        " ",
      )

/**
 * The connector's book files whose file moved or was renamed since the last
 * sync, found by the size, last-modified date and extension of their file. A
 * book file is gone when its path is in the library sync's folder, which the
 * listing covers whole, or when the server answers 404 for it.
 *
 * @throws the WebDAV client's error when the server fails for another reason
 * than a missing file.
 */
export const findMovedWebdavLinks = async ({
  files,
  bookFiles,
  connectorId,
  rootDirectory,
  client,
  db,
}: SyncListing<"webdav"> & {
  connectorId: string
  /** The folder the library sync lists. */
  rootDirectory: string
  client: WebDAVClient
  db: createNano.DocumentScope<unknown>
}): Promise<MovedLink<"webdav">[]> => {
  const librarySyncFolder = posix.join(rootDirectory, "/")

  return findMovedLinksByFingerprint({
    db,
    links: await find<"link", LinkDocTypeForSource<"webdav">>(db, "link", {
      selector: { type: "webdav", data: { connectorId } },
    }),
    files,
    bookFiles,
    toFingerprint,
    toPathKey: ({ filePath }) => filePath,
    isGone: async function isGoneFromServer(link) {
      const isInLibrarySyncFolder =
        link.data.filePath.startsWith(librarySyncFolder)

      if (isInLibrarySyncFolder) return true

      return readWebdavAnswer(client.stat(link.data.filePath)).then(
        function isFound() {
          return false
        },
        function isMissing(error: unknown) {
          if (toAnsweredStatus(error) === 404) return true

          throw error
        },
      )
    },
  })
}
