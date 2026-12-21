import {
  directives,
  getShelfFolders,
  type LibrarySyncItemRole,
  toLibrarySyncItemRoles,
  waitForAll,
} from "@oboku/shared"
import { type SyncedShelf, syncShelf } from "./shelves/syncShelf.js"
import { removeLibrarySyncFromUnsyncedShelves } from "./shelves/librarySyncIds.js"
import { createOrUpdateBook } from "./books/createOrUpdateBook.js"
import { updateLinkData } from "./linkData.js"
import type { Context } from "./types.js"
import type {
  SynchronizeAbleLibrarySync,
  SynchronizeAbleItem,
} from "../../integrations/plugins/types.js"
import { fetchByIds, getOrCreateTagFromName } from "../../couch/dbHelpers.js"
import { Logger } from "@nestjs/common"
import { from, lastValueFrom, mergeMap, toArray } from "rxjs"
import { CoversService } from "../../covers/covers.service.js"
import { createBookLists } from "./bookLists.js"
import { readCandidates, type SyncCandidates } from "./candidates.js"
import { createStoredDirectivesFinder } from "./storedDirectives.js"

const logger = new Logger("sync")

/**
 * Once every item is synced, removes the library sync from the shelves
 * the run did not sync. A run that fails, or that syncs a partial listing,
 * removes it from none.
 *
 * @returns the ids of the shelves whose metadata refresh the caller must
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

  const findStoredDirectives = createStoredDirectivesFinder(
    ctx,
    synchronizeAble.items,
  )
  const roles = toLibrarySyncItemRoles(
    synchronizeAble.items,
    function toTreeItem(item) {
      return {
        name: item.name,
        type: item.type,
        directives: findStoredDirectives(item),
        children: item.items ?? [],
      }
    },
    { shelfFolders: getShelfFolders(ctx.librarySync) },
  )

  await waitForAll([
    syncTags({ ctx, roles }),
    nameItemTagsInReport({ ctx, roles }),
  ])
  const movedLinkIds = await relocateMovedBooks({
    ctx,
    items: synchronizeAble.items,
    roles,
  })
  const candidates = await readCandidates(ctx)

  /**
   * Order matters for protection checks: tags → books → shelves.
   * - Tags were created above so they're ready when books reference them.
   * - The run creates/updates shelves (no metadata refresh), then books
   *   (with their tags), so books are tagged before any shelf refresh
   *   reads them.
   * - The ids of the shelves to refresh are returned to the caller so
   *   their refreshes are only emitted once all books are persisted with their
   *   tags and `isShelfProtected` sees the true picture.
   * - `bookLists` is closed before this returns, so the shelves list every
   *   book of the run when their refreshes read them.
   */
  const bookLists = createBookLists(ctx)
  const syncedShelves = await syncListing({
    ctx,
    items: synchronizeAble.items,
    roles,
    maxConcurrentItems,
    candidates,
    syncBook: function syncBook({ item, parents }) {
      return createOrUpdateBook({
        ctx,
        item,
        parents,
        shelfParents: toShelfParents(parents, roles),
        coversService,
        movedLinkIds,
        bookLists,
        candidates,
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
    await removeLibrarySyncFromUnsyncedShelves(
      ctx,
      new Set(syncedShelves.map(({ shelfId }) => shelfId)),
    )
  }

  const shelfIdsToRefresh = syncedShelves
    .filter(({ usesSameCredentials }) => usesSameCredentials)
    .map(({ shelfId }) => shelfId)

  return [...new Set(shelfIdsToRefresh)]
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

      ctx.syncReport.upsertReference(id, tag)

      if (created) {
        logger.log(`syncTags ${tag} created with id ${id}`)

        ctx.syncReport.addTag({ _id: id, name: tag })
      }
    }),
  )
}

const nameItemTagsInReport = async ({
  ctx,
  roles,
}: {
  ctx: Context
  roles: ReadonlyMap<SynchronizeAbleItem, LibrarySyncItemRole>
}) => {
  const itemTagIds = new Set(
    Array.from(roles)
      .filter(([, role]) => role !== "ignored")
      .flatMap(([item]) => item.tags ?? []),
  )
  const itemTags = await fetchByIds(ctx.db, "tag", [...itemTagIds])

  for (const { _id, name } of itemTags) {
    if (name) ctx.syncReport.upsertReference(_id, name)
  }
}

/**
 * The folder whose shelf a book joins, as a list of one or none: the nearest
 * folder above it that is a shelf now. A shelf that a book joined in an
 * earlier sync keeps it, even once another shelf is nearer to the book or the
 * folder is no longer a shelf.
 */
const toShelfParents = (
  parents: ReadonlyArray<SynchronizeAbleItem>,
  roles: ReadonlyMap<SynchronizeAbleItem, LibrarySyncItemRole>,
) => parents.filter((parent) => roles.get(parent) === "shelf").slice(-1)

/** A file to sync as a book, with the folders above it. */
type BookToSync = {
  item: SynchronizeAbleItem
  parents: SynchronizeAbleItem[]
}

type ShelfFolder = {
  item: SynchronizeAbleItem
  books: BookToSync[]
}

/**
 * The shelf folders under `items`, each with the books under it, and the
 * books under no shelf.
 */
const toSyncPlan = (
  items: ReadonlyArray<SynchronizeAbleItem>,
  parents: SynchronizeAbleItem[],
  roles: ReadonlyMap<SynchronizeAbleItem, LibrarySyncItemRole>,
): { shelfFolders: ShelfFolder[]; books: BookToSync[] } => {
  const plans = items.map(function toPlanOfItem(item) {
    const role = roles.get(item)
    const itemParents = [...parents, item]
    const children = item.items ?? []

    if (role === "book") return { shelfFolders: [], books: [{ item, parents }] }

    if (role === "folder") return toSyncPlan(children, itemParents, roles)

    if (role === "shelf") {
      const childPlan = toSyncPlan(children, itemParents, roles)

      return {
        shelfFolders: [
          { item, books: childPlan.books },
          ...childPlan.shelfFolders,
        ],
        books: [],
      }
    }

    return { shelfFolders: [], books: [] }
  })

  return {
    shelfFolders: plans.flatMap(({ shelfFolders }) => shelfFolders),
    books: plans.flatMap(({ books }) => books),
  }
}

/**
 * `sync` for each input, with at most `maxConcurrent` syncs in progress at
 * the same time. Like `Promise.allSettled`, it never rejects. The results come
 * in the order that the syncs settle.
 */
const settleAllWithLimit = <Input, Output>(
  inputs: ReadonlyArray<Input>,
  sync: (input: Input) => Promise<Output>,
  maxConcurrent: number,
): Promise<PromiseSettledResult<Output>[]> =>
  lastValueFrom(
    from(inputs).pipe(
      mergeMap(async function settle(
        input,
      ): Promise<PromiseSettledResult<Output>> {
        try {
          return { status: "fulfilled", value: await sync(input) }
        } catch (reason) {
          return { status: "rejected", reason }
        }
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

type TopLevelItemSync = {
  shelves: SyncedShelf[]
  failures: unknown[]
}

/**
 * Syncs the top-level items one at a time. For each one, it syncs the
 * shelves first, then the books, with at most `maxConcurrentItems` in
 * progress. The books of a shelf that failed do not sync.
 *
 * A source can list one file under two top-level items, as an OPDS catalog
 * does (`listEachBookOncePerTopFolder`). Two syncs of that file at the same
 * time would each create its book.
 *
 * If an item fails, the other items still sync. The run then rejects with the
 * first failure to settle.
 *
 * @returns the shelves that the run synced.
 */
const syncListing = async ({
  ctx,
  items,
  roles,
  maxConcurrentItems,
  candidates,
  syncBook,
}: {
  ctx: Context
  items: ReadonlyArray<SynchronizeAbleItem>
  roles: ReadonlyMap<SynchronizeAbleItem, LibrarySyncItemRole>
  maxConcurrentItems: number
  candidates: Pick<SyncCandidates, "findShelves" | "setShelf">
  syncBook: (book: BookToSync) => Promise<void>
}): Promise<SyncedShelf[]> => {
  const syncTopLevelItem = async (
    item: SynchronizeAbleItem,
  ): Promise<TopLevelItemSync> => {
    const { shelfFolders, books } = toSyncPlan([item], [], roles)
    const settledShelfFolders = await settleAllWithLimit(
      shelfFolders,
      async function syncShelfFolder(folder) {
        return {
          shelf: await syncShelf({
            ctx,
            item: folder.item,
            candidates,
          }),
          books: folder.books,
        }
      },
      maxConcurrentItems,
    )
    const syncedShelfFolders = toFulfilledValues(settledShelfFolders)
    const settledBooks = await settleAllWithLimit(
      [...books, ...syncedShelfFolders.flatMap((folder) => folder.books)],
      syncBook,
      maxConcurrentItems,
    )

    return {
      shelves: syncedShelfFolders.map(({ shelf }) => shelf),
      failures: [
        ...toRejectionReasons(settledShelfFolders),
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

  return topLevelItemSyncs.flatMap(({ shelves }) => shelves)
}
