import type createNano from "nano"
import { describe, expect, it, onTestFinished, vi } from "vitest"
import { type BookListJoin, createBookLists } from "./bookLists.js"
import { SyncReport } from "./SyncReport.js"

// A copy of the interval in bookLists.ts, which does not export it.
const BOOK_LIST_WRITE_INTERVAL_MS = 5_000

type StoredList = {
  _id: string
  _rev: string
  rx_model: "obokucollection" | "tag"
  books: string[]
}

const createListsDb = (
  lists: StoredList[],
  { failingListId }: { failingListId?: string } = {},
) => {
  const listsById = new Map(lists.map((list) => [list._id, list]))
  const inserted: StoredList[] = []
  const writeFailure = new Error("CouchDB refused the write")

  const db = {
    fetch: async function readListsById({ keys }: { keys: string[] }) {
      return {
        rows: keys.map(function toRow(key) {
          const list = listsById.get(key)

          return list
            ? { id: key, key, value: { rev: list._rev }, doc: { ...list } }
            : { key, error: "not_found" }
        }),
      }
    },
    insert: async function writeList(list: StoredList) {
      if (list._id === failingListId) throw writeFailure

      inserted.push(list)
      listsById.set(list._id, list)

      return { ok: true, id: list._id, rev: `${list._rev}-next` }
    },
    // createBookLists reads and writes its lists with fetch and insert only.
  } as unknown as createNano.DocumentScope<unknown>

  return { db, inserted, writeFailure }
}

const collectionNamed = (_id: string, books: string[] = []): StoredList => ({
  _id,
  _rev: "1-a",
  rx_model: "obokucollection",
  books,
})

const tagNamed = (_id: string, books: string[] = []): StoredList => ({
  _id,
  _rev: "1-a",
  rx_model: "tag",
  books,
})

const joinCollection = (
  collectionId: string,
  bookId: string,
): BookListJoin => ({
  rx_model: "obokucollection",
  list: { _id: collectionId },
  bookId,
})

const joinTag = (tagId: string, bookId: string): BookListJoin => ({
  rx_model: "tag",
  list: { _id: tagId },
  bookId,
})

describe("createBookLists", () => {
  it("writes the books that join a list in one write per interval, before it closes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
    onTestFinished(function restoreRealTimers() {
      vi.useRealTimers()
    })
    const { db, inserted } = createListsDb([collectionNamed("dune")])
    const bookLists = createBookLists({
      db,
      syncReport: new SyncReport("library-sync", "reader@example.com"),
    })

    bookLists.add(joinCollection("dune", "book-dune"))
    bookLists.add(joinCollection("dune", "book-messiah"))
    await vi.advanceTimersByTimeAsync(BOOK_LIST_WRITE_INTERVAL_MS)
    await expect.poll(() => inserted).toHaveLength(1)

    bookLists.add(joinCollection("dune", "book-children"))
    await bookLists.close()

    expect(inserted.map(({ books }) => books)).toEqual([
      ["book-dune", "book-messiah"],
      ["book-dune", "book-messiah", "book-children"],
    ])
  })

  it("adds only the books a list lacks, and reports the books it added", async () => {
    const { db, inserted } = createListsDb([
      collectionNamed("dune", ["book-dune"]),
      tagNamed("tag-classic"),
    ])
    const syncReport = new SyncReport("library-sync", "reader@example.com")
    const addBooksToCollection = vi.spyOn(syncReport, "addBooksToCollection")
    const addOrUpdateBookToTag = vi.spyOn(syncReport, "addOrUpdateBookToTag")
    const bookLists = createBookLists({ db, syncReport })

    bookLists.add(joinCollection("dune", "book-dune"))
    bookLists.add(joinCollection("dune", "book-messiah"))
    bookLists.add(joinTag("tag-classic", "book-dune"))
    await bookLists.close()

    expect(inserted).toHaveLength(2)
    expect(inserted.find(({ _id }) => _id === "dune")?.books).toEqual([
      "book-dune",
      "book-messiah",
    ])
    expect(addBooksToCollection).toHaveBeenCalledExactlyOnceWith({
      collection: { _id: "dune" },
      books: [{ _id: "book-messiah" }],
    })
    expect(addOrUpdateBookToTag).toHaveBeenCalledExactlyOnceWith({
      tag: { _id: "tag-classic" },
      book: { _id: "book-dune" },
    })
  })

  it("skips a collection or a tag that is gone", async () => {
    const { db, inserted } = createListsDb([])
    const bookLists = createBookLists({
      db,
      syncReport: new SyncReport("library-sync", "reader@example.com"),
    })

    bookLists.add(joinTag("tag-deleted", "book-dune"))

    await expect(bookLists.close()).resolves.toBeUndefined()
    expect(inserted).toEqual([])
  })

  it("fails on close with the write that failed, once the other lists are written", async () => {
    const { db, inserted, writeFailure } = createListsDb(
      [collectionNamed("dune"), tagNamed("tag-classic")],
      { failingListId: "dune" },
    )
    const bookLists = createBookLists({
      db,
      syncReport: new SyncReport("library-sync", "reader@example.com"),
    })

    bookLists.add(joinCollection("dune", "book-dune"))
    bookLists.add(joinTag("tag-classic", "book-dune"))

    await expect(bookLists.close()).rejects.toBe(writeFailure)
    expect(inserted.map(({ _id }) => _id)).toEqual(["tag-classic"])
  })
})
