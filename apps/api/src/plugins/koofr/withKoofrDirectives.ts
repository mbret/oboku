import type { KoofrLibrarySyncDirectives, KoofrLocation } from "@oboku/shared"
import type { SynchronizeAbleItem } from "../types.js"

const toExactKey = ({ mountId, path }: KoofrLocation) => `${mountId}:${path}`

const toKeyInAnyCase = (location: KoofrLocation) =>
  toExactKey(location).toLowerCase()

const toItemLocation = ({
  linkData,
}: SynchronizeAbleItem<"koofr">): KoofrLocation => ({
  mountId: linkData.mountId,
  path: linkData.filePath,
})

const toExactKeys = (
  items: ReadonlyArray<SynchronizeAbleItem<"koofr">>,
): string[] =>
  items.flatMap(function toItemAndChildrenKeys(item) {
    return [toExactKey(toItemLocation(item)), ...toExactKeys(item.items ?? [])]
  })

/**
 * Koofr ignores the case of paths, so a stored path that matches no item
 * exactly, such as after a rename by case only, matches an item in any case.
 * A device that Koofr connects can hold two names that differ by case only,
 * so a stored path that matches an item exactly matches only that one.
 */
export const withKoofrDirectives = (
  items: ReadonlyArray<SynchronizeAbleItem<"koofr">>,
  storedDirectives: ReadonlyArray<KoofrLibrarySyncDirectives>,
): SynchronizeAbleItem<"koofr">[] => {
  const itemExactKeys = new Set(toExactKeys(items))
  const directivesByExactKey = new Map(
    storedDirectives.map(function toExactEntry({ directives, ...location }) {
      return [toExactKey(location), directives]
    }),
  )
  const directivesOfUnmatchedPathsInAnyCase = new Map(
    storedDirectives
      .filter((stored) => !itemExactKeys.has(toExactKey(stored)))
      .map(function toEntryInAnyCase({ directives, ...location }) {
        return [toKeyInAnyCase(location), directives]
      }),
  )

  const withItemDirectives = (
    item: SynchronizeAbleItem<"koofr">,
  ): SynchronizeAbleItem<"koofr"> => {
    const location = toItemLocation(item)
    const directives =
      directivesByExactKey.get(toExactKey(location)) ??
      directivesOfUnmatchedPathsInAnyCase.get(toKeyInAnyCase(location))

    return {
      ...item,
      ...(directives ? { directives } : {}),
      ...(item.items ? { items: item.items.map(withItemDirectives) } : {}),
    }
  }

  return items.map(withItemDirectives)
}
