import {
  directives,
  type LibrarySyncItemRole,
  toLibrarySyncItemRoles,
  waitForAll,
} from "@oboku/shared"
import {
  type SyncedCollection,
  syncCollection,
} from "./collections/syncCollection.js"
import { removeLibrarySyncFromUnsyncedCollections } from "./collections/librarySyncIds.js"
import { createOrUpdateBook } from "./books/createOrUpdateBook.js"
import { updateLinkData } from "./linkData.js"
import type { Context } from "./types.js"
import type {
  SynchronizeAbleLibrarySync,
  SynchronizeAbleItem,
} from "../../plugins/types.js"
import { getOrCreateTagFromName } from "../../couch/dbHelpers.js"
import { Logger } from "@nestjs/common"
import {
  catchError,
  defer,
  from,
  lastValueFrom,
  map,
  mergeMap,
  of,
  toArray,
} from "rxjs"
import { CoversService } from "../../covers/covers.service.js"
import { createBookLists } from "./bookLists.js"

const logger = new Logger("sync")

function isFolder(
  item: SynchronizeAbleLibrarySync | SynchronizeAbleItem,
): item is SynchronizeAbleItem {
  return (item as SynchronizeAbleItem).type === "folder"
}

function isFile(
  item: SynchronizeAbleLibrarySync | SynchronizeAbleItem,
): item is SynchronizeAbleItem {
  return (item as SynchronizeAbleItem).type === "file"
}

/**
 * Once every item is synced, removes the library sync from the collections
 * the run did not sync. A run that fails, or that syncs a partial listing,
 * removes it from none.
 *
 * @returns the ids of the collections whose metadata refresh the caller must
 * emit now that every book is persisted with its tags.
 */
export const synchronizeFromLibrarySync = async (
  synchronizeAble: SynchronizeAbleLibrarySync,
  ctx: Context,
  coversService: CoversService,
  { maxConcurrentItems }: { maxConcurrentItems: number },
): Promise<string[]> => {
  logger.log(
    `Sync run for user ${ctx.userName} with library sync ${ctx.dataSourceId}`,
  )

  const roles = toLibrarySyncItemRoles(
    synchronizeAble.items,
    function toTreeItem(item) {
      return {
        name: item.name,
        type: item.type,
        directives: item.directives,
        children: item.items ?? [],
      }
    },
  )

  await syncTags({ ctx, roles })
  const movedLinkIds = await relocateMovedBooks({
    ctx,
    items: synchronizeAble.items,
    roles,
  })

  /**
   * Order matters for protection checks: tags → books → collections.
   * - Tags were created above so they're ready when books reference them.
   * - The run creates/updates collections (no metadata refresh), then books
   *   (with their tags), so books are tagged before any collection refresh
   *   reads them.
   * - The ids of the collections to refresh are returned to the caller so
   *   their refreshes are only emitted once all books are persisted with their
   *   tags and `isCollectionProtected` sees the true picture.
   * - `bookLists` is closed before this returns, so the collections list every
   *   book of the run when their refreshes read them.
   */
  const bookLists = createBookLists(ctx)
  const syncedCollections = await syncListing({
    ctx,
    items: synchronizeAble.items,
    roles,
    maxConcurrentItems,
    syncBook: function syncBook(book) {
      return createOrUpdateBook({
        ctx,
        ...book,
        coversService,
        movedLinkIds,
        bookLists,
      })
    },
  }).catch(async function closeBookListsAndFail(error: unknown) {
    await bookLists.close().catch(function logBookListsFailure(listsError) {
      logger.error(listsError)
    })

    throw error
  })

  await bookLists.close()

  const isWholeSourceListed = !synchronizeAble.isPartial

  if (isWholeSourceListed) {
    await removeLibrarySyncFromUnsyncedCollections(
      ctx,
      new Set(syncedCollections.map(({ collectionId }) => collectionId)),
    )
  }

  const collectionIdsToRefresh = syncedCollections
    .filter(({ usesSameCredentials }) => usesSameCredentials)
    .map(({ collectionId }) => collectionId)

  return [...new Set(collectionIdsToRefresh)]
}

/** Every file of a listing, at any depth, those under an ignored folder too. */
const toListedFiles = (
  items: ReadonlyArray<SynchronizeAbleItem>,
): SynchronizeAbleItem[] =>
  items.flatMap(function toFiles(item) {
    return item.type === "file" ? [item] : toListedFiles(item.items ?? [])
  })

/**
 * Points the book files whose file moved at their file, before the books are
 * looked up by where their file is, so each keeps its book.
 */
const relocateMovedBooks = async ({
  ctx,
  items,
  roles,
}: {
  ctx: Context
  items: ReadonlyArray<SynchronizeAbleItem>
  roles: ReadonlyMap<SynchronizeAbleItem, LibrarySyncItemRole>
}): Promise<ReadonlySet<string>> => {
  const files = toListedFiles(items)
  const movedLinks = await ctx.plugin.findMovedLinks(
    {
      files,
      bookFiles: files.filter((file) => roles.get(file) === "book"),
    },
    ctx,
  )

  for (const { link, linkData } of movedLinks) {
    await updateLinkData(ctx, link, linkData)
  }

  return new Set(movedLinks.map(({ link }) => link._id))
}

/**
 * We first go through all folders and items and create the tags. This way we avoid concurrent tags creation and we can later
 * easily retrieve tags ids.
 */
const syncTags = async ({
  ctx,
  roles,
}: {
  ctx: Context
  roles: ReadonlyMap<SynchronizeAbleItem, LibrarySyncItemRole>
}) => {
  const tagNames = new Set(
    Array.from(roles)
      .filter(([, role]) => role !== "ignored")
      .flatMap(
        ([item]) => directives.extractDirectivesFromName(item.name).tags,
      ),
  )

  logger.log(`syncTags found ${tagNames.size} tags`)

  await waitForAll(
    Array.from(tagNames, async function getOrCreateTag(tag) {
      const { created, id } = await getOrCreateTagFromName(ctx.db, tag)

      if (created) {
        logger.log(`syncTags ${tag} created with id ${id}`)

        ctx.syncReport.addTag({ _id: id, name: tag })
      }
    }),
  )
}

/**
 * The folders above a book that are collections now. A folder that became a
 * collection in an earlier sync keeps its books, but gets no new ones once it
 * is no longer a collection.
 */
const toCollectionParents = (
  parents: ReadonlyArray<SynchronizeAbleItem>,
  roles: ReadonlyMap<SynchronizeAbleItem, LibrarySyncItemRole>,
) => parents.filter((parent) => roles.get(parent) === "collection")

type ItemToSync = {
  item: SynchronizeAbleItem
  parents: SynchronizeAbleItem[]
}

type BookToSync = ItemToSync & {
  /** The folders above the book that are collections, which it joins. */
  collectionParents: SynchronizeAbleItem[]
}

/** What the sync of an item leaves to sync under it. */
type SyncedItem = {
  collections: SyncedCollection[]
  subfolders: ItemToSync[]
  books: BookToSync[]
}

const NOTHING_SYNCED: SyncedItem = {
  collections: [],
  subfolders: [],
  books: [],
}

/**
 * `Promise.allSettled` of `sync` for each input, with at most `maxConcurrent`
 * syncs in progress at the same time. The results come in the order that the
 * syncs settled.
 */
const settleAllWithLimit = <Input, Output>(
  inputs: ReadonlyArray<Input>,
  sync: (input: Input) => Promise<Output>,
  maxConcurrent: number,
): Promise<PromiseSettledResult<Output>[]> =>
  lastValueFrom(
    from(inputs).pipe(
      mergeMap(function settle(input) {
        return defer(async function startSync() {
          return sync(input)
        }).pipe(
          map(function toFulfilled(value): PromiseSettledResult<Output> {
            return { status: "fulfilled", value }
          }),
          catchError(function toRejected(reason: unknown) {
            return of<PromiseSettledResult<Output>>({
              status: "rejected",
              reason,
            })
          }),
        )
      }, maxConcurrent),
      toArray(),
    ),
  )

const toFulfilledValues = <Value>(results: PromiseSettledResult<Value>[]) =>
  results.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  )

const toRejectionReasons = (results: PromiseSettledResult<unknown>[]) =>
  results.flatMap((result) =>
    result.status === "rejected" ? [result.reason] : [],
  )

/**
 * Syncs the items of `level`, then the subfolders of the items that synced,
 * one level after the other. The items under a folder that failed do not
 * sync.
 */
const syncLevelByLevel = async (
  level: ItemToSync[],
  syncItemOfLevel: (item: ItemToSync) => Promise<SyncedItem>,
  maxConcurrentItems: number,
): Promise<PromiseSettledResult<SyncedItem>[]> => {
  if (level.length === 0) return []

  const settledItems = await settleAllWithLimit(
    level,
    syncItemOfLevel,
    maxConcurrentItems,
  )
  const nextLevel = toFulfilledValues(settledItems).flatMap(
    ({ subfolders }) => subfolders,
  )

  return [
    ...settledItems,
    ...(await syncLevelByLevel(nextLevel, syncItemOfLevel, maxConcurrentItems)),
  ]
}

type TopLevelItemSync = {
  collections: SyncedCollection[]
  failures: unknown[]
}

/**
 * Syncs the top-level items one after the other. Under each, the folders sync
 * first, then the books, with at most `maxConcurrentItems` items in progress
 * in the run. When an item fails, the others still sync, and the run rejects
 * with the first failure once every item settled.
 *
 * @returns the collections that the run synced.
 */
const syncListing = async ({
  ctx,
  items,
  roles,
  maxConcurrentItems,
  syncBook,
}: {
  ctx: Context
  items: ReadonlyArray<SynchronizeAbleItem>
  roles: ReadonlyMap<SynchronizeAbleItem, LibrarySyncItemRole>
  maxConcurrentItems: number
  syncBook: (book: BookToSync) => Promise<void>
}): Promise<SyncedCollection[]> => {
  const syncTopLevelItem = async (
    item: SynchronizeAbleItem,
  ): Promise<TopLevelItemSync> => {
    const settledItems = await syncLevelByLevel(
      [{ item, parents: [] }],
      function syncItemWithRoles(itemToSync) {
        return syncItem({ ctx, roles, ...itemToSync })
      },
      maxConcurrentItems,
    )
    const syncedItems = toFulfilledValues(settledItems)
    const settledBooks = await settleAllWithLimit(
      syncedItems.flatMap(({ books }) => books),
      syncBook,
      maxConcurrentItems,
    )

    return {
      collections: syncedItems.flatMap(({ collections }) => collections),
      failures: [
        ...toRejectionReasons(settledItems),
        ...toRejectionReasons(settledBooks),
      ],
    }
  }

  const topLevelItemSyncs: TopLevelItemSync[] = []

  for (const item of items) {
    topLevelItemSyncs.push(await syncTopLevelItem(item))
  }

  const failures = topLevelItemSyncs.flatMap(({ failures }) => failures)
  const hasFailed = failures.length > 0

  if (hasFailed) throw failures[0]

  return topLevelItemSyncs.flatMap(({ collections }) => collections)
}

/**
 * Syncs the tags of an item and the collection of a folder, then returns the
 * subfolders and books to sync under it. A top-level file returns itself as
 * its book.
 */
const syncItem = async ({
  ctx,
  roles,
  item,
  parents,
}: ItemToSync & {
  ctx: Context
  roles: ReadonlyMap<SynchronizeAbleItem, LibrarySyncItemRole>
}): Promise<SyncedItem> => {
  const metadataForFolder = directives.extractDirectivesFromName(item.name)
  logger.log(`syncItem ${item.name}: metadata `)

  const role = roles.get(item)

  if (role === "ignored") {
    logger.log(`syncItem ${item.name}: ignored!`)
    return NOTHING_SYNCED
  }

  await waitForAll(
    metadataForFolder.tags.map((name) => getOrCreateTagFromName(ctx.db, name)),
  )

  if (item.type === "file") {
    return {
      ...NOTHING_SYNCED,
      books: [
        {
          item,
          parents: [...parents, item],
          collectionParents: toCollectionParents(parents, roles),
        },
      ],
    }
  }

  const collections =
    role === "collection" ? [await syncCollection({ ctx, item })] : []
  const childParents = [...parents, item]
  const children = item.items ?? []

  logger.log(`syncItem ${item.name}: with items ${children.length} items, done`)

  return {
    collections,
    subfolders: children.filter(isFolder).map(function toSubfolder(child) {
      return { item: child, parents: childParents }
    }),
    books: children
      .filter(function isBookFile(child) {
        return isFile(child) && roles.get(child) === "book"
      })
      .map(function toBook(child) {
        return {
          item: child,
          parents: childParents,
          collectionParents: toCollectionParents(childParents, roles),
        }
      }),
  }
}
