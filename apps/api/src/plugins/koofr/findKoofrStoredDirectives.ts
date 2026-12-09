import {
  createStoredEntryFinder,
  getDataFromLibrarySync,
  type KoofrLibrarySyncDocType,
  type KoofrLinkData,
  type LibrarySyncDocType,
  PLUGIN_KOOFR_TYPE,
  toKoofrLinkLocation,
  toKoofrLocationKey,
  toKoofrLooseLocationKey,
} from "@oboku/shared"
import type createNano from "nano"
import { find } from "../../couch/dbHelpers.js"
import { toLatestDate } from "./toLatestDate.js"

const isKoofrLibrarySync = (
  librarySync: LibrarySyncDocType,
): librarySync is KoofrLibrarySyncDocType =>
  librarySync.type === PLUGIN_KOOFR_TYPE

/**
 * The directives that the user's Koofr library syncs store for the file or
 * folder of `linkData`. Several library syncs of one connector can cover it:
 * the directives of each apply.
 */
export const findKoofrStoredDirectives = async ({
  db,
  linkData,
}: {
  db: createNano.DocumentScope<unknown>
  linkData: Pick<KoofrLinkData, "connectorId" | "mountId" | "filePath">
}): Promise<{
  directives: string[]
  /** When the user last changed them, if a library sync recorded it. */
  modifiedAt: string | undefined
}> => {
  const librarySyncs = await find(db, "datasource", {
    selector: { type: PLUGIN_KOOFR_TYPE },
  })
  const itemKey = toKoofrLocationKey(toKoofrLinkLocation(linkData))
  const storedEntries = librarySyncs
    .filter(isKoofrLibrarySync)
    .flatMap(function toStoredEntryOfItem(librarySync) {
      const { connectorId, directives = [] } =
        getDataFromLibrarySync<"koofr">(librarySync) ?? {}
      const isOfSameConnector = connectorId === linkData.connectorId

      if (!isOfSameConnector) return []

      const storedEntry = createStoredEntryFinder({
        entries: directives,
        toKey: toKoofrLocationKey,
        itemKeys: [itemKey],
        toLooseKey: toKoofrLooseLocationKey,
      })(itemKey)

      return storedEntry ? [storedEntry] : []
    })

  return {
    directives: storedEntries.flatMap(({ directives }) => directives),
    modifiedAt: toLatestDate(
      storedEntries.flatMap(({ modifiedAt }) =>
        modifiedAt ? [modifiedAt] : [],
      ),
    ),
  }
}
