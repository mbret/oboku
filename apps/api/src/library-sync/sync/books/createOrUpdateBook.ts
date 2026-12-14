import { type BookDocType, directives, getBookCoverKey } from "@oboku/shared"
import type { SynchronizeAbleItem } from "../../../integrations/plugins/types.js"
import { addTagIdsToBook, updateTagsForBook } from "./updateTagsForBook.js"
import { synchronizeBookWithParentShelves } from "./synchronizeBookWithParentShelves.js"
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
import { updateLinkData } from "../linkData.js"
import { logger, logMetadataRefreshFailure } from "./logger.js"
import type { BookLists } from "../bookLists.js"
import type { StoredLink, SyncCandidates } from "../candidates.js"
import { toStackWithCauses } from "../../../http/stackWithCauses.js"

export const createOrUpdateBook = async ({
  ctx,
  parents,
  shelfParents,
  item,
  coversService,
  movedLinkIds,
  bookLists,
  candidates,
}: {
  ctx: Context
  parents: SynchronizeAbleItem[]
  /** The folders above the book that are shelves, which it joins. */
  shelfParents: SynchronizeAbleItem[]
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
    const linkMatch = await candidates.findLink(linkIdentity)

    let existingBook: BookDocType | null = null

    if (!linkMatch) {
      logger.log(`No link found for ${item.name}`)
    } else {
      await updateLinkData(ctx, linkMatch.link, item.linkData)

      const [storedBook] = await fetchByIds(db, "book", [linkMatch.link.book])
      existingBook = storedBook ?? null

      if (!existingBook) {
        logger.log(`Phantom book found for link ${linkMatch.link._id}`)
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

    if (!linkMatch || !existingBook) {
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

      const { id: bookId, book: insertedBook } = await createBook(db, {
        isAttachedToDataSource: true,
        metadata: [
          {
            title: item.name,
            type: "link",
          },
        ],
        ...librarySyncFileDownloadOverride,
      })
      const newBook = {
        _id: bookId,
        tags: insertedBook.tags,
        collections: insertedBook.collections,
      }

      syncReport.addBook(bookId, item.name)

      const relinkToNewBook = async (link: StoredLink): Promise<StoredLink> => {
        logger.log(
          `Update link book reference for ${item.name} to a valid book id`,
        )

        await atomicUpdate(ctx.db, "link", link._id, (old) => ({
          ...old,
          book: bookId,
        }))

        syncReport.updateLink(link._id)

        return { _id: link._id, type: link.type, book: bookId, data: link.data }
      }

      const insertLinkOfNewBook = async (): Promise<StoredLink> => {
        const newlyCreatedLink = await insert(db, "link", {
          type: sourceType,
          book: bookId,
          data: item.linkData,
          createdAt: new Date().toISOString(),
          modifiedAt: null,
          rxdbMeta: {
            lwt: Date.now(),
          },
        })

        syncReport.addLink(newlyCreatedLink.id, item.name)

        return {
          _id: newlyCreatedLink.id,
          type: sourceType,
          book: bookId,
          data: item.linkData,
        }
      }

      const bookLink = linkMatch
        ? await relinkToNewBook(linkMatch.link)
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

      await synchronizeBookWithParentShelves(newBook, shelfParents, ctx, {
        bookLists,
        candidates,
      })

      /**
       * Because it's a new book, we start a metadata refresh. When we matched an
       * existing link, only refresh if it uses the same connector/credentials as
       * the current library sync; when we created a new link we can always refresh.
       */
      const canRefreshMetadata = linkMatch?.isUsingSameSourceCredentials ?? true
      if (canRefreshMetadata) {
        await ctx
          .refreshBookMetadata({ bookId })
          .catch(logMetadataRefreshFailure(bookId))
      } else {
        syncReport.bookHasDifferentLink(bookId)
      }
    } else {
      /**
       * We already have a link that exist for this library sync with this book.
       * We will try to retrieve the book and update it if needed.
       */
      await synchronizeBookWithParentShelves(existingBook, shelfParents, ctx, {
        bookLists,
        candidates,
      })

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
      const wasFileMoved = movedLinkIds.has(linkMatch.link._id)
      const metadataRefreshNeeded =
        metadataAreOlderThanModifiedDate || !coverExists || wasFileMoved

      const shouldRefreshMetadata =
        linkMatch.isUsingSameSourceCredentials && metadataRefreshNeeded

      if (shouldRefreshMetadata) {
        await ctx
          .refreshBookMetadata({ bookId: existingBook._id })
          .catch(logMetadataRefreshFailure(existingBook._id))

        logger.log(
          `book ${existingBook._id}: metadata refresh triggered (file modified: ${metadataAreOlderThanModifiedDate}, no cover: ${!coverExists}, file moved: ${wasFileMoved})`,
        )
      } else if (
        metadataRefreshNeeded &&
        !linkMatch.isUsingSameSourceCredentials
      ) {
        syncReport.bookHasDifferentLink(existingBook._id)
      }
    }

    logger.log(`createOrUpdateBook "${item.name}": done`)
  } catch (e) {
    logger.error(
      `createOrUpdateBook "${item.name}": failed`,
      toStackWithCauses(e),
    )

    throw e
  }
}
