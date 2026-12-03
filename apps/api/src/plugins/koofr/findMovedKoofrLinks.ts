import {
  getKoofrFileInfo,
  KoofrApiError,
  type KoofrCredentials,
  type KoofrLinkData,
  type LinkDocTypeForSource,
  toKoofrLinkLocation,
  toKoofrLocationKey,
} from "@oboku/shared"
import type createNano from "nano"
import { find } from "../../couch/dbHelpers.js"
import { findMovedLinksByFingerprint } from "../findMovedLinksByFingerprint.js"
import type { MovedLink, SyncListing } from "../types.js"

const toPathKey = (linkData: Pick<KoofrLinkData, "mountId" | "filePath">) =>
  toKoofrLocationKey(toKoofrLinkLocation(linkData))

/** Koofr answers 404 for a missing file, and 403 for a place the account no longer has. */
const isMissingFromKoofr = (error: unknown) =>
  error instanceof KoofrApiError &&
  (error.status === 404 || error.status === 403)

/**
 * The connector's book files whose file moved or was renamed since the last
 * sync, found by the MD5 of their file. A book file is gone when Koofr no
 * longer finds it or its place.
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
}): Promise<MovedLink<"koofr">[]> =>
  findMovedLinksByFingerprint({
    db,
    links: await find<"link", LinkDocTypeForSource<"koofr">>(db, "link", {
      selector: { type: "koofr", data: { connectorId } },
    }),
    files,
    bookFiles,
    toFingerprint: ({ hash }) => hash,
    toPathKey,
    isGone: async function isGoneFromKoofr(link) {
      return getKoofrFileInfo(credentials, toKoofrLinkLocation(link.data)).then(
        function isFound() {
          return false
        },
        function isMissing(error: unknown) {
          if (isMissingFromKoofr(error)) return true

          throw error
        },
      )
    },
  })
