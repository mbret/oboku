import { addTagsToBookIfNotExist, find } from "../../../couch/dbHelpers.js"
import { Logger } from "@nestjs/common"
import type nano from "nano"
import type { BookLists } from "../bookLists.js"
import type { SyncReport } from "../SyncReport.js"
import type { BookDocType } from "@oboku/shared"

const logger = new Logger("sync")

type TagWriteOptions = {
  db: nano.DocumentScope<unknown>
  syncReport: SyncReport
  bookLists: Pick<BookLists, "add">
}

const joinTags = (
  bookLists: Pick<BookLists, "add">,
  bookId: string,
  tagIds: readonly string[],
) => {
  for (const tagId of tagIds) {
    bookLists.add({ rx_model: "tag", listId: tagId, bookId })
  }
}

export const addTagIdsToBook = async (
  book: Partial<BookDocType> & { _id: string },
  tagIds: readonly string[],
  { db, syncReport, bookLists }: TagWriteOptions,
) => {
  const { appliedTagIds, bookUpdated } = await addTagsToBookIfNotExist(
    db,
    book._id,
    tagIds,
  )

  if (bookUpdated) {
    syncReport.addOrUpdateTagsToBook({
      tags: appliedTagIds.map((_id) => ({ _id })),
      book,
    })
  }

  joinTags(bookLists, book._id, appliedTagIds)
}

/**
 * We only add new tags for now, we never remove any old tags.
 *
 * It joins the book to its tags on every sync, also to the tags the book
 * has already, so a tag that missed the book lists it again.
 * @param book its `tags` decide whether the book needs a write.
 * @param tagNames use the name and lookup the id inside the method. Do not pass id.
 */
export const updateTagsForBook = async (
  book: Pick<BookDocType, "_id" | "tags">,
  tagNames: string[],
  { db, syncReport, bookLists }: TagWriteOptions,
) => {
  const tags = await find(db, `tag`, {
    selector: { name: { $in: tagNames } },
    fields: [`_id`],
  })
  const tagIds = tags.map((tag) => tag._id)

  const hasEveryTag = tagIds.every((tagId) => book.tags.includes(tagId))

  if (hasEveryTag) {
    joinTags(bookLists, book._id, tagIds)

    return
  }

  await addTagIdsToBook(book, tagIds, { db, syncReport, bookLists })

  logger.log(`book ${book._id} has new tags detected and has been updated`)
}
