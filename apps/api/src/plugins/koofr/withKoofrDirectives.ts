import {
  createStoredEntryFinder,
  type KoofrLibrarySyncDirectives,
  type KoofrLocation,
  toKoofrLocationKey,
  toKoofrLooseLocationKey,
} from "@oboku/shared"
import type { SynchronizeAbleItem } from "../types.js"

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
    const directives = findStoredDirectives(
      toKoofrLocationKey(toItemLocation(item)),
    )?.directives

    return {
      ...item,
      ...(directives ? { directives } : {}),
      ...(item.items ? { items: item.items.map(withItemDirectives) } : {}),
    }
  }

  return items.map(withItemDirectives)
}
