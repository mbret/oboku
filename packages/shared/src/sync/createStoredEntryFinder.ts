/**
 * Finds what a library sync stores for an item, by the item's key. A stored
 * entry whose key matches no item exactly matches by its loose key, such as a
 * path in any case for a source that ignores case: after a rename by case
 * only, its entry still finds the item. A stored entry that matches an item
 * exactly matches only that one.
 */
export const createStoredEntryFinder = <E>({
  entries,
  toKey,
  itemKeys,
  toLooseKey,
}: {
  entries: ReadonlyArray<E>
  toKey: (entry: E) => string
  itemKeys: Iterable<string>
  toLooseKey: (key: string) => string
}) => {
  const entriesByKey = new Map(entries.map((entry) => [toKey(entry), entry]))
  const knownItemKeys = new Set(itemKeys)
  const unmatchedEntriesByLooseKey = new Map(
    entries
      .filter((entry) => !knownItemKeys.has(toKey(entry)))
      .map((entry) => [toLooseKey(toKey(entry)), entry]),
  )

  return function findStoredEntry(itemKey: string) {
    return (
      entriesByKey.get(itemKey) ??
      unmatchedEntriesByLooseKey.get(toLooseKey(itemKey))
    )
  }
}
