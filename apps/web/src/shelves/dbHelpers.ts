import { combineLatest, distinctUntilChanged, from, map } from "rxjs"
import type { DeepReadonlyObject } from "rxdb"
import type { Database } from "../rxdb"
import { type ShelfDocType, isShallowEqual } from "@oboku/shared"
import { observeBooks } from "../books/dbHelpers"

export const observeIsShelfCoveredByLibrarySync = (
  database: Database,
  shelf: Pick<DeepReadonlyObject<ShelfDocType>, "librarySyncIds">,
) =>
  database.datasource.findByIds([...(shelf.librarySyncIds ?? [])]).$.pipe(
    map(function hasExistingLibrarySync(librarySyncsById) {
      return librarySyncsById.size > 0
    }),
  )

export const getShelfById = (database: Database, id: string) => {
  return from(database.collections.obokucollection.findOne(id).exec()).pipe(
    map((result) => result?.toJSON()),
  )
}

/**
 * The virtual shelf of the books in no shelf this device holds. A
 * book whose shelf ids all point to deleted shelves, or to
 * shelves the device has not received yet, is one of them.
 */
export const observeEmptyShelf = ({
  db,
  id,
  includeProtected,
  isNotInterested,
}: {
  db: Database
  id: string
  includeProtected: boolean
  isNotInterested?: "with" | "none" | "only" | undefined
}) => {
  const books$ = observeBooks({
    db,
    isNotInterested,
    protected: includeProtected ? "with" : "none",
  })
  const heldShelfIds$ = db.obokucollection.find().$.pipe(
    map(function toHeldShelfIds(shelves) {
      return new Set(shelves.map(({ _id }) => _id))
    }),
  )

  return combineLatest([books$, heldShelfIds$]).pipe(
    map(function toIdsOfBooksInNoHeldShelf([books, heldShelfIds]) {
      return books
        .filter(function isInNoHeldShelf(book) {
          return !book.collections.some((shelfId) => heldShelfIds.has(shelfId))
        })
        .map(({ _id }) => _id)
    }),
    distinctUntilChanged(isShallowEqual),
    map(function toEmptyShelf(bookIds): ShelfDocType {
      return {
        _id: id,
        _rev: ``,
        books: bookIds,
        createdAt: new Date().toISOString(),
        modifiedAt: null,
        rx_model: "obokucollection",
        rxdbMeta: { lwt: 0 },
        metadata: [{ type: "user", title: "Books without collection" }],
      }
    }),
  )
}
