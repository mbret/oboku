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
import { CoversService } from "../../covers/covers.service.js"
import { type BookLists, createBookLists } from "./bookLists.js"
import { readCandidates, type SyncCandidates } from "./candidates.js"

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
  const candidates = await readCandidates(ctx)

  /**
   * Order matters for protection checks: tags → books → collections.
   * - Tags were created above so they're ready when books reference them.
   * - syncItem creates/updates collections (no metadata refresh) and books
   *   (with their tags), so books are tagged before any collection refresh
   *   reads them.
   * - The ids of the collections to refresh are returned to the caller so
   *   their refreshes are only emitted once all books are persisted with their
   *   tags and `isCollectionProtected` sees the true picture.
   * - `bookLists` is closed before this returns, so the collections list every
   *   book of the run when their refreshes read them.
   */
  const bookLists = createBookLists(ctx)
  const syncedCollections: SyncedCollection[] = []

  try {
    for (const item of synchronizeAble.items) {
      syncedCollections.push(
        ...(await syncItem({
          ctx,
          item,
          roles,
          parents: [],
          coversService,
          movedLinkIds,
          bookLists,
          candidates,
        })),
      )
    }
  } catch (error) {
    await bookLists.close().catch(function logBookListsFailure(listsError) {
      logger.error(listsError)
    })

    throw error
  }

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

const syncItem = async ({
  ctx,
  roles,
  item,
  parents,
  coversService,
  movedLinkIds,
  bookLists,
  candidates,
}: {
  ctx: Context
  roles: ReadonlyMap<SynchronizeAbleItem, LibrarySyncItemRole>
  item: SynchronizeAbleItem
  parents: SynchronizeAbleItem[]
  coversService: CoversService
  movedLinkIds: ReadonlySet<string>
  bookLists: Pick<BookLists, "add">
  candidates: SyncCandidates
}): Promise<SyncedCollection[]> => {
  const metadataForFolder = directives.extractDirectivesFromName(item.name)
  logger.log(`syncItem ${item.name}: metadata `)

  const role = roles.get(item)
  const isCollection = role === "collection"

  if (role === "ignored") {
    logger.log(`syncItem ${item.name}: ignored!`)
    return []
  }

  await waitForAll(
    metadataForFolder.tags.map((name) => getOrCreateTagFromName(ctx.db, name)),
  )

  const collectionFromItem = isCollection
    ? [await syncCollection({ ctx, item, candidates })]
    : []

  const collectionsSyncedInFolder = isFolder(item)
    ? await waitForAll(
        (item.items || []).map(async function syncSubItem(subItem): Promise<
          SyncedCollection[]
        > {
          if (isFile(subItem) && roles.get(subItem) === "book") {
            await createOrUpdateBook({
              ctx,
              item: subItem,
              parents: [...parents, item],
              collectionParents: toCollectionParents([...parents, item], roles),
              coversService,
              movedLinkIds,
              bookLists,
              candidates,
            })
          } else if (isFolder(subItem)) {
            return syncItem({
              ctx,
              roles,
              item: subItem,
              parents: [...parents, item],
              coversService,
              movedLinkIds,
              bookLists,
              candidates,
            })
          }

          return []
        }),
      )
    : []

  if (isFile(item)) {
    await createOrUpdateBook({
      ctx,
      item,
      parents: [...parents, item],
      collectionParents: toCollectionParents(parents, roles),
      coversService,
      movedLinkIds,
      bookLists,
      candidates,
    })
  }

  logger.log(
    `syncItem ${item.name}: with items ${item.items?.length || 0} items, done`,
  )

  return [...collectionFromItem, ...collectionsSyncedInFolder.flat()]
}
