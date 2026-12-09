import {
  createStoredEntryFinder,
  type KoofrLibrarySyncDirectives,
  type KoofrLocation,
  toKoofrLocationKey,
  toKoofrLooseLocationKey,
} from "@oboku/shared"
import type { SynchronizeAbleItem } from "../types.js"
import { toLatestDate } from "./toLatestDate.js"

const toItemLocation = ({
  linkData,
}: SynchronizeAbleItem<"koofr">): KoofrLocation => ({
  mountId: linkData.mountId,
  path: linkData.filePath,
})

const toItemKeys = (
  items: ReadonlyArray<SynchronizeAbleItem<"koofr">>,
): string[] =>
  items.flatMap(function toItemAndChildrenKeys(item) {
    return [
      toKoofrLocationKey(toItemLocation(item)),
      ...toItemKeys(item.items ?? []),
    ]
  })

/**
 * Gives each item the directives that the library sync stores for it. An item
 * whose directives changed after the item did takes the date of that change
 * as its `modifiedAt`, so that the sync refreshes it.
 */
export const withKoofrDirectives = (
  items: ReadonlyArray<SynchronizeAbleItem<"koofr">>,
  storedDirectives: ReadonlyArray<KoofrLibrarySyncDirectives>,
): SynchronizeAbleItem<"koofr">[] => {
  const findStoredDirectives = createStoredEntryFinder({
    entries: storedDirectives,
    toKey: toKoofrLocationKey,
    itemKeys: toItemKeys(items),
    toLooseKey: toKoofrLooseLocationKey,
  })

  const withItemDirectives = (
    item: SynchronizeAbleItem<"koofr">,
  ): SynchronizeAbleItem<"koofr"> => {
    const storedDirectives = findStoredDirectives(
      toKoofrLocationKey(toItemLocation(item)),
    )
    const modifiedAt =
      toLatestDate([
        item.modifiedAt,
        ...(storedDirectives?.modifiedAt ? [storedDirectives.modifiedAt] : []),
      ]) ?? item.modifiedAt

    return {
      ...item,
      modifiedAt,
      ...(storedDirectives ? { directives: storedDirectives.directives } : {}),
      ...(item.items ? { items: item.items.map(withItemDirectives) } : {}),
    }
  }

  return items.map(withItemDirectives)
}
