import {
  createBookDefaults,
  type BookDocType,
  type ShelfDocType,
} from "@oboku/shared"
import { describe, expect, it, vi } from "vitest"
import { SyncReport } from "../SyncReport.js"
import { repairShelfBooks } from "./repairShelfBooks.js"
import { CouchRequestError } from "../../../couch/couchRequestError.js"

const bookListingShelf = (_id: string, title = _id): BookDocType => ({
  ...createBookDefaults(),
  _id,
  _rev: "1-a",
  rxdbMeta: { lwt: 0 },
  rx_model: "book",
  collections: ["shelf"],
  metadata: [{ type: "link", title }],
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
  shelf: ShelfDocType | undefined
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
      fetch: async function readBooksById({ keys }: { keys: string[] }) {
        return {
          offset: 0,
          total_rows: keys.length,
          rows: booksListingShelf
            .filter((book) => keys.includes(book._id))
            .map(function toFetchedRow(book) {
              return {
                id: book._id,
                key: book._id,
                value: { rev: book._rev },
                doc: book,
              }
            }),
        }
      },
      get: async function readShelf() {
        if (!shelf) {
          throw new CouchRequestError("CouchDB answered 404", { status: 404 })
        }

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

    const repairedShelf = await repairShelfBooks({
      ctx,
      shelfId: "shelf",
    })

    expect(ctx.insert).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        books: ["book-live", "book-deleted", "book-not-listed"],
      }),
    )
    expect(repairedShelf?.books).toEqual([
      "book-live",
      "book-deleted",
      "book-not-listed",
    ])
  })

  it("reports each added book by its title, also a book that the sync did not read", async () => {
    const ctx = createSyncContext({
      shelf: shelfWith(["book-live"]),
      booksListingShelf: [
        bookListingShelf("book-live", "Dune.epub"),
        bookListingShelf("book-added-by-hand", "Hyperion.epub"),
      ],
    })

    await repairShelfBooks({ ctx, shelfId: "shelf" })

    expect(ctx.syncReport.prepare().report).toEqual([
      expect.objectContaining({
        id: "shelf",
        linkedTo: [
          {
            id: "book-added-by-hand",
            label: "Hyperion.epub",
            rx_model: "book",
          },
        ],
      }),
    ])
  })

  it("writes nothing when the shelf lists every book that lists it", async () => {
    const ctx = createSyncContext({
      shelf: shelfWith(["book-live", "book-deleted"]),
      booksListingShelf: [bookListingShelf("book-live")],
    })

    const repairedShelf = await repairShelfBooks({
      ctx,
      shelfId: "shelf",
    })

    expect(ctx.insert).not.toHaveBeenCalled()
    expect(repairedShelf?.books).toEqual(["book-live", "book-deleted"])
  })

  it("resolves with nothing when the shelf is missing", async () => {
    const ctx = createSyncContext({
      shelf: undefined,
      booksListingShelf: [bookListingShelf("book-live")],
    })

    await expect(
      repairShelfBooks({ ctx, shelfId: "shelf" }),
    ).resolves.toBeUndefined()
    expect(ctx.insert).not.toHaveBeenCalled()
  })
})
