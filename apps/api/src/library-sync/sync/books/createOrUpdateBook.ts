import {
  type BookDocType,
  createBookDefaults,
  directives,
  getBookCoverKey,
} from "@oboku/shared"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import { addTagIdsToBook, updateTagsForBook } from "./updateTagsForBook.js"
import { synchronizeBookWithParentCollections } from "./synchronizeBookWithParentCollections.js"
import {
  addLinkToBookIfNotExist,
  atomicUpdate,
  createBook,
  fetchByIds,
  insert,
} from "../../../couch/dbHelpers.js"
import type { Context } from "../types.js"
import type { CoversService } from "../../../covers/covers.service.js"
import { firstValueFrom } from "rxjs"
import { findLiveLinksOfLiveBooks } from "./findLiveLinksOfLiveBooks.js"
import { updateLinkData } from "../linkData.js"
import { logger, logMetadataRefreshFailure } from "./logger.js"
import type { BookLists } from "../bookLists.js"
import type {
  LinkCandidate,
  StoredLink,
  SyncCandidates,
} from "../candidates.js"

/**
 * Picks the best link for the current sync from candidates that have a valid
 * book. Prefers the one using the same connector/credentials as the library sync
 * so metadata refresh can run.
 */
function getBestLinkCandidate(links: LinkCandidate[]): LinkCandidate | null {
  if (links.length === 0) return null
  return links.find((l) => l.isUsingSameSourceCredentials) ?? links[0] ?? null
}

export const createOrUpdateBook = async ({
  ctx,
  parents,
  collectionParents,
  item,
  coversService,
  movedLinkIds,
  bookLists,
  candidates,
}: {
  ctx: Context
  parents: SynchronizeAbleItem[]
  /** The folders above the book that are collections, which it joins. */
  collectionParents: SynchronizeAbleItem[]
  item: SynchronizeAbleItem
  coversService: CoversService
  /**
   * The book files whose file moved in this sync. A moved file can have a
   * new name, which a metadata refresh reads.
   */
  movedLinkIds: ReadonlySet<string>
  bookLists: Pick<BookLists, "add">
  candidates: SyncCandidates
}) => {
  const { sourceType, syncReport, db } = ctx

  try {
    logger.log(`createOrUpdateBook "${item.name}"`)

    const parentTagNames = parents.reduce(
      (tags: string[], parent) => [
        ...tags,
        ...directives.extractDirectivesFromName(parent.name).tags,
      ],
      [],
    )
    const metadata = directives.extractDirectivesFromName(item.name)

    const linkIdentity = ctx.plugin.toLinkIdentity(item, ctx)
    const linkCandidates = candidates.findLinks(linkIdentity)
    const liveLinks = await findLiveLinksOfLiveBooks(db, linkCandidates)
    const linkMatchingItem = getBestLinkCandidate(liveLinks)

    if (!linkMatchingItem) {
      logger.log(`No link found for ${item.name}`)
    }

    if (linkMatchingItem) {
      await updateLinkData(ctx, linkMatchingItem, item.linkData)
    }

    let existingBook: BookDocType | null = null

    if (linkMatchingItem && !linkMatchingItem.book) {
      logger.log(
        `Link ${linkMatchingItem._id} found for ${item.name} but no book attached`,
      )
    }

    if (linkMatchingItem?.book) {
      const [storedBook] = await fetchByIds(db, "book", [linkMatchingItem.book])
      existingBook = storedBook ?? null

      if (!existingBook) {
        logger.log(`Phantom book found for link ${linkMatchingItem._id}`)
      } else {
        if (!existingBook.isAttachedToDataSource) {
          logger.log(
            `createOrUpdateBook "${item.name}": isAttachedToDataSource is false and therefore will be migrated as true`,
            existingBook._id,
          )

          await atomicUpdate(db, "book", existingBook._id, (data) => ({
            ...data,
            isAttachedToDataSource: true,
          }))

          syncReport.updateBook(existingBook._id)
        }
      }
    }

    syncReport.upsertReference(existingBook?._id, item.name)

    if (!linkMatchingItem || !existingBook) {
      let bookId = existingBook?._id

      if (!bookId) {
        logger.log(
          `createOrUpdateBook "${item.name}": new file detected, creating book`,
        )

        /**
         * Library sync-level default for `metadataFileDownloadEnabled`. We only
         * apply it to brand-new books, and only when the user explicitly
         * opted out at the library sync level (`false`). Any other value
         * (`undefined`, `null`, `true`) is treated as "no override" so the
         * book keeps the system default.
         */
        const librarySyncFileDownloadOverride =
          ctx.librarySync.metadataFileDownloadEnabled === false
            ? { metadataFileDownloadEnabled: false as const }
            : {}

        const insertedBook = await createBook(db, {
          isAttachedToDataSource: true,
          metadata: [
            {
              title: item.name,
              type: "link",
            },
          ],
          ...librarySyncFileDownloadOverride,
        })
        bookId = insertedBook.id

        syncReport.addBook(bookId, item.name)
      }

      if (!bookId) throw new Error("Book not found or not created")

      const newBookId = bookId
      const { tags, collections } = createBookDefaults()
      const newBook = { _id: newBookId, tags, collections }

      const relinkToNewBook = async (
        link: LinkCandidate,
      ): Promise<StoredLink> => {
        logger.log(
          `Update link book reference for ${item.name} to a valid book id`,
        )

        await atomicUpdate(ctx.db, "link", link._id, (old) => ({
          ...old,
          book: newBookId,
        }))

        syncReport.updateLink(link._id)

        return { ...link, book: newBookId }
      }

      const insertLinkOfNewBook = async (): Promise<StoredLink> => {
        const newlyCreatedLink = await insert(db, "link", {
          type: sourceType,
          book: newBookId,
          data: item.linkData,
          createdAt: new Date().toISOString(),
          modifiedAt: null,
          rxdbMeta: {
            lwt: Date.now(),
          },
        })

        syncReport.addLink(newlyCreatedLink.id)

        return {
          _id: newlyCreatedLink.id,
          type: sourceType,
          book: newBookId,
          data: item.linkData,
        }
      }

      const bookLink = linkMatchingItem
        ? await relinkToNewBook(linkMatchingItem)
        : await insertLinkOfNewBook()

      candidates.setLink(bookLink)

      const addedLinkResponse = await addLinkToBookIfNotExist(
        db,
        bookId,
        bookLink._id,
      )

      if (addedLinkResponse) {
        syncReport.updateBook(bookId)
      }

      await updateTagsForBook(newBook, [...metadata.tags, ...parentTagNames], {
        db,
        syncReport,
        bookLists,
      })

      await addTagIdsToBook({ _id: bookId }, item.tags ?? [], {
        db,
        syncReport,
        bookLists,
      })

      await synchronizeBookWithParentCollections(
        newBook,
        collectionParents,
        ctx,
        { bookLists, candidates },
      )

      /**
       * Because it's a new book, we start a metadata refresh. When we matched an
       * existing link, only refresh if it uses the same connector/credentials as
       * the current library sync; when we created a new link we can always refresh.
       */
      const canRefreshMetadata = linkMatchingItem
        ? linkMatchingItem.isUsingSameSourceCredentials
        : true
      if (canRefreshMetadata) {
        await ctx
          .refreshBookMetadata({ bookId })
          .catch(logMetadataRefreshFailure)
      } else {
        syncReport.bookHasDifferentLink(bookId)
      }
    } else {
      /**
       * We already have a link that exist for this library sync with this book.
       * We will try to retrieve the book and update it if needed.
       */
      await synchronizeBookWithParentCollections(
        existingBook,
        collectionParents,
        ctx,
        { bookLists, candidates },
      )

      await updateTagsForBook(
        existingBook,
        [...metadata.tags, ...parentTagNames],
        { db, syncReport, bookLists },
      )

      await addTagIdsToBook(existingBook, item.tags ?? [], {
        db,
        syncReport,
        bookLists,
      })

      /**
       * Start the refresh after the tag writes above: it reads the stored
       * tags to know whether the book is protected.
       */
      const lastMetadataUpdatedAt = new Date(
        existingBook?.lastMetadataUpdatedAt || 0,
      )

      const metadataAreOlderThanModifiedDate =
        lastMetadataUpdatedAt < new Date(item.modifiedAt || 0)

      const coverObjectKey = getBookCoverKey(ctx.userNameHex, existingBook._id)
      const coverExists = await firstValueFrom(
        coversService.isCoverExist(coverObjectKey),
      )
      const wasFileMoved = movedLinkIds.has(linkMatchingItem._id)
      const metadataRefreshNeeded =
        metadataAreOlderThanModifiedDate || !coverExists || wasFileMoved

      const shouldRefreshMetadata =
        linkMatchingItem.isUsingSameSourceCredentials && metadataRefreshNeeded

      if (shouldRefreshMetadata) {
        await ctx
          .refreshBookMetadata({ bookId: existingBook._id })
          .catch(logMetadataRefreshFailure)

        logger.log(
          `book ${existingBook._id}: metadata refresh triggered (file modified: ${metadataAreOlderThanModifiedDate}, no cover: ${!coverExists}, file moved: ${wasFileMoved})`,
        )
      } else if (
        metadataRefreshNeeded &&
        !linkMatchingItem.isUsingSameSourceCredentials
      ) {
        syncReport.bookHasDifferentLink(existingBook._id)
      }
    }

    logger.log(`createOrUpdateBook "${item.name}": done`)
  } catch (e) {
    logger.error(
      `createOrUpdateBook something went wrong for book ${item.name}`,
    )
    logger.error(e)

    throw e
  }
}
