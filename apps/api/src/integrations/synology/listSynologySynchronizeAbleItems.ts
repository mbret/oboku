import {
  createConcurrencyLimit,
  type SourceType,
  type SynchronizeAbleItem,
  toTopMostItems,
} from "@oboku/shared"

const SYNOLOGY_SYNC_CONCURRENCY = 2

type SynologySyncItemFields<TSourceType extends SourceType> = Omit<
  SynchronizeAbleItem<TSourceType>,
  "items" | "type"
>

/** What a library sync keeps of an item of the NAS, or nothing to leave it out. */
export type SynologySyncEntry<TSourceType extends SourceType, TItem> =
  | (SynologySyncItemFields<TSourceType> & { type: "file" })
  | (SynologySyncItemFields<TSourceType> & {
      type: "folder"
      listChildren: () => Promise<ReadonlyArray<TItem>>
    })
  | undefined

/**
 * `items` and the items under them, in their folders, as
 * `toSyncEntry` keeps them. A folder that keeps no item is left out. At most
 * two requests to the NAS run at the same time.
 *
 * @throws the error of the first folder that the NAS cannot list.
 */
export const listSynologySynchronizeAbleTree = async <
  TSourceType extends SourceType,
  TItem,
>({
  items,
  toSyncEntry,
}: {
  items: ReadonlyArray<TItem>
  toSyncEntry: (item: TItem) => SynologySyncEntry<TSourceType, TItem>
}) => {
  const runWithinLimit = createConcurrencyLimit(SYNOLOGY_SYNC_CONCURRENCY)

  const toSyncItems = async (
    siblings: ReadonlyArray<TItem>,
  ): Promise<SynchronizeAbleItem<TSourceType>[]> =>
    (await Promise.all(siblings.map(toSyncItem))).filter(
      (item) => item !== undefined,
    )

  const toSyncItem = async (
    item: TItem,
  ): Promise<SynchronizeAbleItem<TSourceType> | undefined> => {
    const entry = toSyncEntry(item)

    if (entry?.type !== "folder") return entry

    const { listChildren, ...folder } = entry
    const children = await toSyncItems(await runWithinLimit(listChildren))

    return children.length > 0 ? { ...folder, items: children } : undefined
  }

  return toSyncItems(items)
}

/**
 * The items of `picks` and the items under them, in their folders, as
 * `toSyncEntry` keeps them. A folder that keeps no item is left out. At most
 * two requests to the NAS run at the same time.
 *
 * @throws the error of the first pick or folder that the NAS cannot read.
 */
export const listSynologySynchronizeAbleItems = async <
  TSourceType extends SourceType,
  TItem,
>({
  picks,
  readPick,
  toPickPath,
  toSyncEntry,
}: {
  picks: ReadonlyArray<string>
  readPick: (pick: string) => Promise<TItem>
  /** The path of a picked item, so that a pick inside another one is left out. */
  toPickPath: (item: TItem) => string | undefined
  toSyncEntry: (item: TItem) => SynologySyncEntry<TSourceType, TItem>
}) => {
  const runWithinLimit = createConcurrencyLimit(SYNOLOGY_SYNC_CONCURRENCY)

  const pickedItems = await Promise.all(
    Array.from(new Set(picks), function readPickWithinLimit(pick) {
      return runWithinLimit(function readPickedItem() {
        return readPick(pick)
      })
    }),
  )

  return listSynologySynchronizeAbleTree({
    items: toTopMostItems(pickedItems, toPickPath),
    toSyncEntry,
  })
}
