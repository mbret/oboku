import {
  createStoredEntryFinder,
  type KoofrLibrarySyncDirectives,
  type KoofrLocation,
} from "@oboku/shared"
import type { SynchronizeAbleItem } from "../types.js"

const toKey = ({ mountId, path }: KoofrLocation) => `${mountId}:${path}`

/** Koofr ignores the case of paths. */
const toLooseKey = (key: string) => key.toLowerCase()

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
    return [toKey(toItemLocation(item)), ...toItemKeys(item.items ?? [])]
  })

export const withKoofrDirectives = (
  items: ReadonlyArray<SynchronizeAbleItem<"koofr">>,
  storedDirectives: ReadonlyArray<KoofrLibrarySyncDirectives>,
): SynchronizeAbleItem<"koofr">[] => {
  const findStoredDirectives = createStoredEntryFinder({
    entries: storedDirectives,
    toKey,
    itemKeys: toItemKeys(items),
    toLooseKey,
  })

  const withItemDirectives = (
    item: SynchronizeAbleItem<"koofr">,
  ): SynchronizeAbleItem<"koofr"> => {
    const directives = findStoredDirectives(
      toKey(toItemLocation(item)),
    )?.directives

    return {
      ...item,
      ...(directives ? { directives } : {}),
      ...(item.items ? { items: item.items.map(withItemDirectives) } : {}),
    }
  }

  return items.map(withItemDirectives)
}
