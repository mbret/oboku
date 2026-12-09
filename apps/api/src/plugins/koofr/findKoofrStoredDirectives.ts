import {
  getDataFromLibrarySync,
  getKoofrFileInfo,
  KoofrApiError,
  type KoofrCredentials,
  type KoofrLibrarySyncDirectives,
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

const isKoofrNotFound = (error: unknown) =>
  error instanceof KoofrApiError && error.status === 404

/**
 * Whether Koofr holds an item spelled exactly as `path`. Koofr's own storage
 * ignores the case of paths and answers with the item's current spelling. A
 * place of another service, such as Google Drive, can hold two items whose
 * names differ by case only.
 */
const isItemSpelledAs = async (
  credentials: KoofrCredentials,
  { mountId, path }: Pick<KoofrLibrarySyncDirectives, "mountId" | "path">,
) => {
  try {
    const item = await getKoofrFileInfo(credentials, { mountId, path })

    return item.name === path.split("/").at(-1)
  } catch (error) {
    if (isKoofrNotFound(error)) return false

    throw error
  }
}

/**
 * The entry that a library sync stores for the item of `itemKey`: the one of
 * its exact path, else one whose path differs by case only, when the item was
 * renamed by case. An entry that still names another item is not its entry.
 */
const findStoredEntryOfItem = async ({
  entries,
  itemKey,
  credentials,
}: {
  entries: ReadonlyArray<KoofrLibrarySyncDirectives>
  itemKey: string
  credentials: KoofrCredentials
}) => {
  const exactEntry = entries.find(
    (entry) => toKoofrLocationKey(entry) === itemKey,
  )

  if (exactEntry) return exactEntry

  const entryInAnotherCase = entries.find(
    (entry) =>
      toKoofrLooseLocationKey(toKoofrLocationKey(entry)) ===
      toKoofrLooseLocationKey(itemKey),
  )

  if (!entryInAnotherCase) return undefined

  const isEntryOfAnotherItem = await isItemSpelledAs(
    credentials,
    entryInAnotherCase,
  )

  return isEntryOfAnotherItem ? undefined : entryInAnotherCase
}

/**
 * The directives that the user's Koofr library syncs store for the file or
 * folder of `linkData`. Several library syncs of one connector can cover it:
 * the directives of each apply.
 */
export const findKoofrStoredDirectives = async ({
  db,
  credentials,
  linkData,
}: {
  db: createNano.DocumentScope<unknown>
  credentials: KoofrCredentials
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
  const entriesOfSameConnector = librarySyncs
    .filter(isKoofrLibrarySync)
    .map((librarySync) => getDataFromLibrarySync<"koofr">(librarySync))
    .filter((data) => data?.connectorId === linkData.connectorId)
    .map((data) => data?.directives ?? [])
  const storedEntries = (
    await Promise.all(
      entriesOfSameConnector.map(function toStoredEntryOfItem(entries) {
        return findStoredEntryOfItem({ entries, itemKey, credentials })
      }),
    )
  ).flatMap((storedEntry) => (storedEntry ? [storedEntry] : []))

  return {
    directives: storedEntries.flatMap(({ directives }) => directives),
    modifiedAt: toLatestDate(
      storedEntries.flatMap(({ modifiedAt }) =>
        modifiedAt ? [modifiedAt] : [],
      ),
    ),
  }
}
