import type createNano from "nano"
import { describe, expect, it, onTestFinished, vi } from "vitest"
import { type BookListJoin, createBookLists } from "./bookLists.js"
import { SyncReport } from "./SyncReport.js"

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
  const writeFailure = new Error("CouchDB refused the write")
  const insert = vi.fn(async function writeList(list: StoredList) {
    if (list._id === failingListId) throw writeFailure

    listsById.set(list._id, list)

    return { ok: true, id: list._id, rev: `${list._rev}-next` }
  })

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
    insert,
    // createBookLists reads and writes its lists with fetch and insert only.
  } as unknown as createNano.DocumentScope<unknown>

  const writtenBooksOf = (listId: string) =>
    insert.mock.calls
      .filter(([list]) => list._id === listId)
      .map(([list]) => list.books)

  return { db, insert, writtenBooksOf, writeFailure }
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

const joinCollection = (listId: string, bookId: string): BookListJoin => ({
  rx_model: "obokucollection",
  listId,
  bookId,
})

const joinTag = (listId: string, bookId: string): BookListJoin => ({
  rx_model: "tag",
  listId,
  bookId,
})

describe("createBookLists", () => {
  it("writes the books that join a list in one write per interval, before it closes", async () => {
    vi.useFakeTimers()
    onTestFinished(function restoreRealTimers() {
      vi.useRealTimers()
    })
    const { db, insert, writtenBooksOf } = createListsDb([
      collectionNamed("dune"),
    ])
    const bookLists = createBookLists({
      db,
      syncReport: new SyncReport("library-sync", "reader@example.com"),
    })

    bookLists.add(joinCollection("dune", "book-dune"))
    bookLists.add(joinCollection("dune", "book-messiah"))
    await vi.advanceTimersToNextTimerAsync()
    await expect.poll(() => insert).toHaveBeenCalledOnce()

    bookLists.add(joinCollection("dune", "book-children"))
    await bookLists.close()

    expect(writtenBooksOf("dune")).toEqual([
      ["book-dune", "book-messiah"],
      ["book-dune", "book-messiah", "book-children"],
    ])
  })

  it("adds only the books a list lacks, and reports the books it added", async () => {
    const { db, insert, writtenBooksOf } = createListsDb([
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

    expect(insert).toHaveBeenCalledTimes(2)
    expect(writtenBooksOf("dune")).toEqual([["book-dune", "book-messiah"]])
    expect(addBooksToCollection).toHaveBeenCalledExactlyOnceWith({
      collection: expect.objectContaining({ _id: "dune" }),
      books: [{ _id: "book-messiah" }],
    })
    expect(addOrUpdateBookToTag).toHaveBeenCalledExactlyOnceWith({
      tag: expect.objectContaining({ _id: "tag-classic" }),
      book: { _id: "book-dune" },
    })
  })

  it("skips a collection or a tag that is gone", async () => {
    const { db, insert } = createListsDb([])
    const bookLists = createBookLists({
      db,
      syncReport: new SyncReport("library-sync", "reader@example.com"),
    })

    bookLists.add(joinTag("tag-deleted", "book-dune"))

    await expect(bookLists.close()).resolves.toBeUndefined()
    expect(insert).not.toHaveBeenCalled()
  })

  it("fails on close with the write that failed, once the other lists are written", async () => {
    const { db, writtenBooksOf, writeFailure } = createListsDb(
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
    expect(writtenBooksOf("tag-classic")).toEqual([["book-dune"]])
  })
})
