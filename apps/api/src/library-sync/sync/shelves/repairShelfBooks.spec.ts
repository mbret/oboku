import {
  createBookDefaults,
  type BookDocType,
  type ShelfDocType,
} from "@oboku/shared"
import { describe, expect, it, vi } from "vitest"
import { SyncReport } from "../SyncReport.js"
import { repairShelfBooks } from "./repairShelfBooks.js"

const bookListingShelf = (_id: string): BookDocType => ({
  ...createBookDefaults(),
  _id,
  _rev: "1-a",
  rxdbMeta: { lwt: 0 },
  rx_model: "book",
  collections: ["shelf"],
})

const shelfWith = (books: string[]): ShelfDocType => ({
  _id: "shelf",
  _rev: "1-a",
  rxdbMeta: { lwt: 0 },
  rx_model: "obokucollection",
  books,
  modifiedAt: null,
  createdAt: "2026-11-01T10:00:00.000Z",
})

const createSyncContext = ({
  shelf,
  booksListingShelf,
}: {
  shelf: ShelfDocType
  booksListingShelf: BookDocType[]
}) => {
  const insert = vi.fn(async function writeShelf(doc: { _id: string }) {
    return { ok: true, id: doc._id, rev: "2-c" }
  })

  return {
    db: {
      find: async function findBooksListingShelf() {
        return { docs: booksListingShelf, bookmark: "last-page" }
      },
      get: async function readShelf() {
        return structuredClone(shelf)
      },
      insert,
    },
    insert,
    syncReport: new SyncReport("library-sync", "user"),
  }
}

describe("repairShelfBooks", () => {
  it("adds a book that lists the shelf, and keeps every id the shelf lists", async () => {
    const ctx = createSyncContext({
      shelf: shelfWith(["book-live", "book-deleted"]),
      booksListingShelf: [
        bookListingShelf("book-live"),
        bookListingShelf("book-not-listed"),
      ],
    })
    const addBooksToShelf = vi.spyOn(ctx.syncReport, "addBooksToShelf")

    await repairShelfBooks({ ctx, shelfId: "shelf" })

    expect(ctx.insert).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        books: ["book-live", "book-deleted", "book-not-listed"],
      }),
    )
    expect(addBooksToShelf).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ books: [{ _id: "book-not-listed" }] }),
    )
  })

  it("writes nothing when the shelf lists every book that lists it", async () => {
    const ctx = createSyncContext({
      shelf: shelfWith(["book-live", "book-deleted"]),
      booksListingShelf: [bookListingShelf("book-live")],
    })

    await repairShelfBooks({ ctx, shelfId: "shelf" })

    expect(ctx.insert).not.toHaveBeenCalled()
  })
})
