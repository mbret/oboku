import {
  type KoofrCredentials,
  type KoofrLinkData,
  type LinkDocTypeForSource,
  toKoofrLinkLocation,
  toKoofrLocationKey,
  toKoofrLooseLocationKey,
} from "@oboku/shared"
import {
  toAnsweredStatus,
  toRemoteRequestKind,
} from "../../http/remoteRequestError.js"
import { getKoofrFileInfo } from "./client.js"
import type createNano from "nano"
import { find } from "../../couch/dbHelpers.js"
import { CONNECTOR_READ_DEADLINE_MS } from "../plugins/connectorHelpers.js"
import { findMovedLinksByFingerprint } from "../plugins/findMovedLinksByFingerprint.js"
import type { MovedLink, SyncListing } from "../plugins/types.js"

const toPathKey = (linkData: Pick<KoofrLinkData, "mountId" | "filePath">) =>
  toKoofrLocationKey(toKoofrLinkLocation(linkData))

/** Koofr answers 404 for a missing file, and 403 for a place the account no longer has. */
const isMissingFromKoofr = (error: unknown) =>
  toRemoteRequestKind(error) === "not-found" || toAnsweredStatus(error) === 403

/**
 * The connector's book files whose file moved or was renamed since the last
 * sync, found by the MD5 of their file. A book file is gone when the listing
 * holds its path in another case, since Koofr ignores the case of paths, or
 * when Koofr no longer finds it or its place.
 *
 * @throws the `RemoteRequestError` of the request when Koofr fails for
 * another reason than a missing file or place, or when its answer is not
 * complete after `CONNECTOR_READ_DEADLINE_MS`.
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
}): Promise<MovedLink<"koofr">[]> => {
  const listedLooseKeys = new Set(
    files.map(({ linkData }) => toKoofrLooseLocationKey(toPathKey(linkData))),
  )

  return findMovedLinksByFingerprint({
    db,
    links: await find<"link", LinkDocTypeForSource<"koofr">>(db, "link", {
      selector: { type: "koofr", data: { connectorId } },
    }),
    files,
    bookFiles,
    toFingerprint: ({ hash }) => hash,
    toPathKey,
    isGone: async function isGoneFromKoofr(link) {
      const looseKey = toKoofrLooseLocationKey(toPathKey(link.data))
      const isRenamedByCaseOnly = listedLooseKeys.has(looseKey)

      if (isRenamedByCaseOnly) return true

      return getKoofrFileInfo(credentials, toKoofrLinkLocation(link.data), {
        signal: AbortSignal.timeout(CONNECTOR_READ_DEADLINE_MS),
      }).then(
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
}
