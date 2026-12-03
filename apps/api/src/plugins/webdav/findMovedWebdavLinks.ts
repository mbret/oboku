import { posix } from "node:path"
import type { LinkDocTypeForSource, WebdavLinkData } from "@oboku/shared"
import type createNano from "nano"
import type { WebDAVClient } from "webdav"
import { find } from "../../couch/dbHelpers.js"
import { toAnsweredStatus } from "../../http/answeredStatus.js"
import { findMovedConnectorLinks } from "../findMovedConnectorLinks.js"
import type { MovedLink, SyncListing } from "../types.js"

/** What a move on a WebDAV server keeps of a file. A server gives no content hash. */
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
 * book file is gone when the server answers 404 for its path.
 *
 * @throws the WebDAV client's error when the server fails for another reason
 * than a missing file.
 */
export const findMovedWebdavLinks = async ({
  files,
  bookFiles,
  connectorId,
  client,
  db,
}: SyncListing<"webdav"> & {
  connectorId: string
  client: WebDAVClient
  db: createNano.DocumentScope<unknown>
}): Promise<MovedLink<"webdav">[]> =>
  findMovedConnectorLinks({
    db,
    links: await find<"link", LinkDocTypeForSource<"webdav">>(db, "link", {
      selector: { type: "webdav", data: { connectorId } },
    }),
    files,
    bookFiles,
    toFingerprint,
    toLocationKey: ({ filePath }) => filePath,
    isGone: async function isGoneFromServer(link) {
      return client.stat(link.data.filePath).then(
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
