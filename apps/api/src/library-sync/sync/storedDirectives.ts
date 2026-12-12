import {
  createStoredEntryFinder,
  type LibrarySyncDocType,
  type SourceType,
  toItemIdentity,
  toItemIdentityKey,
  toLooseItemIdentityKey,
} from "@oboku/shared"
import type { SynchronizeAbleItem } from "../../integrations/plugins/types.js"

const toItemsAtAnyDepth = (
  items: ReadonlyArray<SynchronizeAbleItem>,
): SynchronizeAbleItem[] =>
  items.flatMap(function toItemAndChildren(item) {
    return [item, ...toItemsAtAnyDepth(item.items ?? [])]
  })

/**
 * Finds the directives that the library sync stores for an item of
 * `listing`, at any depth, by the item's identity.
 */
export const createStoredDirectivesFinder = (
  {
    sourceType,
    librarySync,
  }: {
    sourceType: SourceType
    librarySync: Pick<LibrarySyncDocType, "directives">
  },
  listing: ReadonlyArray<SynchronizeAbleItem>,
) => {
  const itemKeys = new Map(
    toItemsAtAnyDepth(listing).flatMap(function toItemKeyEntry(item): [
      SynchronizeAbleItem,
      string,
    ][] {
      const identity = toItemIdentity(sourceType, item.linkData)

      return identity ? [[item, toItemIdentityKey(identity)]] : []
    }),
  )
  const findStoredEntry = createStoredEntryFinder({
    entries: librarySync.directives ?? [],
    toKey: ({ target }) => toItemIdentityKey(target),
    itemKeys: itemKeys.values(),
    toLooseKey: (key) => toLooseItemIdentityKey(sourceType, key),
  })

  return function findStoredDirectives(item: SynchronizeAbleItem) {
    const key = itemKeys.get(item)

    return key === undefined ? undefined : findStoredEntry(key)?.directives
  }
}
