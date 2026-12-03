import {
  addTagsToBookIfNotExist,
  find,
  findOne,
} from "../../../couch/dbHelpers.js"
import { Logger } from "@nestjs/common"
import type nano from "nano"
import type { SyncReport } from "../SyncReport.js"
import type { BookDocType } from "@oboku/shared"

const logger = new Logger("sync")

export const addTagIdsToBook = async (
  book: Partial<BookDocType> & { _id: string },
  tagIds: readonly string[],
  {
    db,
    syncReport,
  }: { db: nano.DocumentScope<unknown>; syncReport: SyncReport },
) => {
  const { appliedTagIds, bookUpdated, tagsUpdated } =
    await addTagsToBookIfNotExist(db, book._id, tagIds)

  if (bookUpdated) {
    syncReport.addOrUpdateTagsToBook({
      tags: appliedTagIds.map((_id) => ({ _id })),
      book,
    })
  }

  tagsUpdated.forEach(function reportBookAddedToTag(tagUpdated) {
    if (tagUpdated) {
      syncReport.addOrUpdateBookToTag({ tag: { _id: tagUpdated.id }, book })
    }
  })
}

/**
 * We only add new tags for now, we never remove any old tags.
 * @param tagNames use the name and lookup the id inside the method. Do not pass id.
 */
export const updateTagsForBook = async (
  book: Partial<BookDocType> & { _id: string },
  tagNames: string[],
  {
    db,
    syncReport,
  }: { db: nano.DocumentScope<unknown>; syncReport: SyncReport },
) => {
  try {
    const { tags: existingTags } =
      (await findOne(
        `book`,
        {
          selector: { _id: book._id },
          fields: [`tags`],
        },
        { db },
      )) || {}

    const tags = await find(db, `tag`, {
      selector: { name: { $in: tagNames } },
      fields: [`_id`],
    })
    const tagIds = tags.map((tag) => tag._id)

    const someNewTagsDoesNotExistYet = tagIds?.some(
      (tag) => !existingTags?.includes(tag),
    )

    if (someNewTagsDoesNotExistYet) {
      await addTagIdsToBook(book, tagIds, { db, syncReport })

      logger.log(`book ${book._id} has new tags detected and has been updated`)
    }
  } catch (e) {
    logger.error(`updateTagsForBook something went wrong for book ${book._id}`)
    logger.error(e)
  }
}
