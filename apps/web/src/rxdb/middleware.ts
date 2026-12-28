import type { UpdateQuery } from "rxdb"
import type { useDatabase } from "./index"
import type { BookDocType, LinkDocType } from "@oboku/shared"

type Database = NonNullable<ReturnType<typeof useDatabase>["db"]>

export const applyHooks = (db: Database) => {
  db.book.postRemove(async (data) => {
    /**
     * Remove any link attached to that book
     */
    await db.link.find({ selector: { book: data._id } }).incrementalRemove()

    await db.annotation
      .find({ selector: { bookId: data._id } })
      .incrementalRemove()
  }, false)

  db.book.postInsert(async (data) => {
    /**
     * When a book is added, make sure to attach it to any links
     */
    await db.link
      .find({
        selector: {
          _id: {
            $in: data.links,
          },
        },
      })
      .update({
        $set: {
          book: data._id,
        },
      } satisfies UpdateQuery<LinkDocType>)
  }, false)

  db.tag.postRemove(async (data) => {
    const booksFromWhichToRemoveTag = await db.book
      .find({
        selector: {
          tags: {
            $in: [data._id],
          },
        },
      })
      .exec()

    // @todo bulk
    await Promise.all(
      booksFromWhichToRemoveTag.map(async (book) => {
        await book.incrementalUpdate({
          $pullAll: {
            tags: [data._id],
          },
        })
      }),
    )

    const librarySyncsFromWhichToRemoveTag = await db.datasource
      .find({
        selector: {
          tags: {
            $in: [data._id],
          },
        },
      })
      .exec()

    await Promise.all(
      librarySyncsFromWhichToRemoveTag.map(
        function removeTagFromLibrarySync(librarySync) {
          return librarySync.incrementalUpdate({
            $pullAll: {
              tags: [data._id],
            },
          })
        },
      ),
    )
  }, false)

  db.obokucollection.postRemove(async (data) => {
    const booksWithShelfAttached = await db.book
      .find({
        selector: {
          collections: {
            $in: [data._id],
          },
        },
      })
      .exec()
    await Promise.all(
      booksWithShelfAttached.map(async (book) =>
        book.incrementalUpdate({
          $pullAll: {
            collections: [data._id],
          },
        } satisfies UpdateQuery<BookDocType>),
      ),
    )
  }, false)
}
