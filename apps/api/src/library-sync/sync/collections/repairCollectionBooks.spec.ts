import {
  createBookDefaults,
  type BookDocType,
  type CollectionDocType,
} from "@oboku/shared"
import { describe, expect, it, vi } from "vitest"
import { SyncReport } from "../SyncReport.js"
import { repairCollectionBooks } from "./repairCollectionBooks.js"

const bookListingCollection = (_id: string): BookDocType => ({
  ...createBookDefaults(),
  _id,
  _rev: "1-a",
  rxdbMeta: { lwt: 0 },
  rx_model: "book",
  collections: ["collection"],
})

const collectionWith = (books: string[]): CollectionDocType => ({
  _id: "collection",
  _rev: "1-a",
  rxdbMeta: { lwt: 0 },
  rx_model: "obokucollection",
  books,
  modifiedAt: null,
  createdAt: "2026-11-01T10:00:00.000Z",
})

const createSyncContext = ({
  collection,
  booksListingCollection,
}: {
  collection: CollectionDocType | undefined
  booksListingCollection: BookDocType[]
}) => {
  const insert = vi.fn(async function writeCollection(doc: { _id: string }) {
    return { ok: true, id: doc._id, rev: "2-c" }
  })

  return {
    db: {
      find: async function findBooksListingCollection() {
        return { docs: booksListingCollection, bookmark: "last-page" }
      },
      get: async function readCollection() {
        if (!collection) {
          throw Object.assign(new Error("missing"), { statusCode: 404 })
        }

        return structuredClone(collection)
      },
      insert,
    },
    insert,
    syncReport: new SyncReport("library-sync", "user"),
  }
}

describe("repairCollectionBooks", () => {
  it("adds a book that lists the collection, and keeps every id the collection lists", async () => {
    const ctx = createSyncContext({
      collection: collectionWith(["book-live", "book-deleted"]),
      booksListingCollection: [
        bookListingCollection("book-live"),
        bookListingCollection("book-not-listed"),
      ],
    })
    const addBooksToCollection = vi.spyOn(
      ctx.syncReport,
      "addBooksToCollection",
    )

    const repairedCollection = await repairCollectionBooks({
      ctx,
      collectionId: "collection",
    })

    expect(ctx.insert).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        books: ["book-live", "book-deleted", "book-not-listed"],
      }),
    )
    expect(repairedCollection?.books).toEqual([
      "book-live",
      "book-deleted",
      "book-not-listed",
    ])
    expect(addBooksToCollection).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ books: [{ _id: "book-not-listed" }] }),
    )
  })

  it("writes nothing when the collection lists every book that lists it", async () => {
    const ctx = createSyncContext({
      collection: collectionWith(["book-live", "book-deleted"]),
      booksListingCollection: [bookListingCollection("book-live")],
    })

    const repairedCollection = await repairCollectionBooks({
      ctx,
      collectionId: "collection",
    })

    expect(ctx.insert).not.toHaveBeenCalled()
    expect(repairedCollection?.books).toEqual(["book-live", "book-deleted"])
  })

  it("resolves with nothing when the collection is missing", async () => {
    const ctx = createSyncContext({
      collection: undefined,
      booksListingCollection: [bookListingCollection("book-live")],
    })

    await expect(
      repairCollectionBooks({ ctx, collectionId: "collection" }),
    ).resolves.toBeUndefined()
    expect(ctx.insert).not.toHaveBeenCalled()
  })
})
