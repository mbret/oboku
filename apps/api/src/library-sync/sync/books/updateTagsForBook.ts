import { addTagsToBookIfNotExist, find } from "../../../couch/dbHelpers.js"
import { Logger } from "@nestjs/common"
import type nano from "nano"
import type { SyncReport } from "../SyncReport.js"
import type { BookDocType } from "@oboku/shared"

const logger = new Logger("sync")

type TagWriteOptions = {
  db: nano.DocumentScope<unknown>
  syncReport: SyncReport
}

export const addTagIdsToBook = async (
  book: Pick<BookDocType, "_id" | "tags">,
  tagIds: readonly string[],
  { db, syncReport }: TagWriteOptions,
) => {
  const { appliedTagIds, bookUpdated } = await addTagsToBookIfNotExist(
    db,
    book._id,
    tagIds,
  )

  if (bookUpdated) {
    syncReport.addOrUpdateTagsToBook({
      tags: appliedTagIds
        .filter((tagId) => !book.tags.includes(tagId))
        .map((_id) => ({ _id })),
      book,
    })
  }
}

/**
 * We only add new tags for now, we never remove any old tags.
 * @param tagNames use the name and lookup the id inside the method. Do not pass id.
 */
export const updateTagsForBook = async (
  book: Pick<BookDocType, "_id" | "tags">,
  tagNames: string[],
  { db, syncReport }: TagWriteOptions,
) => {
  const tags = await find(db, `tag`, {
    selector: { name: { $in: tagNames } },
    fields: [`_id`],
  })
  const tagIds = tags.map((tag) => tag._id)

  const hasEveryTag = tagIds.every((tagId) => book.tags.includes(tagId))

  if (hasEveryTag) return

  await addTagIdsToBook(book, tagIds, { db, syncReport })

  logger.log(`book ${book._id} has new tags detected and has been updated`)
}
