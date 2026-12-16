import type { LinkDocTypeForSource } from "@oboku/shared"
import type createNano from "nano"
import type { WebDAVClient } from "webdav"
import { find } from "../../couch/dbHelpers.js"
import { toRemoteRequestKind } from "../../http/remoteRequestError.js"
import { findMovedLinksByFilePath } from "../plugins/findMovedLinksByFingerprint.js"
import type { MovedLink, SyncListing } from "../plugins/types.js"
import { throwWebdavFailure } from "./operations.js"

/**
 * The connector's book files whose file moved or was renamed since the last
 * sync, found by the size, last-modified date and extension of their file. A
 * book file is gone when its path is in the library sync's folder, which the
 * listing covers whole, or when the server answers 404 for it.
 *
 * @throws the `RemoteRequestError` of the request when the server fails for
 * another reason than a missing file.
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
  return findMovedLinksByFilePath({
    db,
    links: await find<"link", LinkDocTypeForSource<"webdav">>(db, "link", {
      selector: { type: "webdav", data: { connectorId } },
    }),
    files,
    bookFiles,
    listedFolders: [rootDirectory],
    isMissing: function isMissingOnServer(filePath) {
      return client
        .stat(filePath)
        .catch(throwWebdavFailure)
        .then(
          function isFound() {
            return false
          },
          function isMissingOrThrow(error: unknown) {
            const isNotFound = toRemoteRequestKind(error) === "not-found"

            if (isNotFound) return true

            throw error
          },
        )
    },
  })
}
