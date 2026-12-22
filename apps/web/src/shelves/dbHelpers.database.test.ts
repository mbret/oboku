import { createBookDefaults } from "@oboku/shared"
import { firstValueFrom } from "rxjs"
import { describe, expect, it, onTestFinished, vi } from "vitest"
import { openTestDatabase } from "../rxdb/databases.fixture"
import {
  observeEmptyShelf,
  observeIsShelfCoveredByLibrarySync,
} from "./dbHelpers"

describe("observeEmptyShelf", () => {
  it("lists a book in no shelf and a book whose shelves the device does not hold, and leaves out a book in a held shelf", async () => {
    const database = await openTestDatabase()
    const heldShelf = await database.obokucollection.post({
      books: [],
      createdAt: new Date().toISOString(),
      modifiedAt: null,
    })
    const bookInNoShelf = await database.book.post(createBookDefaults())
    const bookOfMissingShelf = await database.book.post({
      ...createBookDefaults(),
      collections: ["missing-shelf"],
    })
    await database.book.post({
      ...createBookDefaults(),
      collections: [heldShelf._id, "missing-shelf"],
    })

    const emptyShelf = await firstValueFrom(
      observeEmptyShelf({
        db: database,
        id: "books-without-shelf",
        title: "Books without a shelf",
        includeProtected: true,
      }),
    )

    expect(emptyShelf.books.toSorted()).toEqual(
      [bookInNoShelf._id, bookOfMissingShelf._id].toSorted(),
    )
  })

  it("leaves out a book once its shelf reaches the device", async () => {
    const database = await openTestDatabase()
    const book = await database.book.post({
      ...createBookDefaults(),
      collections: ["shelf-not-received-yet"],
    })
    const onEmptyShelf = vi.fn()
    const subscription = observeEmptyShelf({
      db: database,
      id: "books-without-shelf",
      title: "Books without a shelf",
      includeProtected: true,
    }).subscribe(onEmptyShelf)
    onTestFinished(function stopObservingEmptyShelf() {
      subscription.unsubscribe()
    })
    await vi.waitFor(function expectBookWithoutShelf() {
      expect(onEmptyShelf).toHaveBeenLastCalledWith(
        expect.objectContaining({ books: [book._id] }),
      )
    })

    await database.obokucollection.insert({
      _id: "shelf-not-received-yet",
      _rev: "",
      rxdbMeta: { lwt: 0 },
      rx_model: "obokucollection",
      books: [book._id],
      createdAt: new Date().toISOString(),
      modifiedAt: null,
    })

    await vi.waitFor(function expectNoBookWithoutShelf() {
      expect(onEmptyShelf).toHaveBeenLastCalledWith(
        expect.objectContaining({ books: [] }),
      )
    })
  })
})

describe("observeIsShelfCoveredByLibrarySync", () => {
  it("covers a shelf that lists a library sync, until that library sync is removed", async () => {
    const database = await openTestDatabase()
    const librarySync = await database.datasource.post({
      type: "dropbox",
      tags: [],
      lastSyncedAt: null,
      syncStatus: null,
      createdAt: new Date().toISOString(),
      modifiedAt: null,
    })
    const shelf = {
      librarySyncIds: ["removed-library-sync", librarySync._id],
    }
    const isCovered = vi.fn<(isCovered: boolean) => void>()
    const subscription = observeIsShelfCoveredByLibrarySync(
      database,
      shelf,
    ).subscribe(isCovered)
    onTestFinished(function unsubscribeFromCoverage() {
      subscription.unsubscribe()
    })

    await vi.waitFor(function expectCovered() {
      expect(isCovered).toHaveBeenLastCalledWith(true)
    })

    await librarySync.remove()

    await vi.waitFor(function expectNoLongerCovered() {
      expect(isCovered).toHaveBeenLastCalledWith(false)
    })
  })

  it("does not cover a shelf that lists no library sync", async () => {
    const database = await openTestDatabase()

    const isCovered = await firstValueFrom(
      observeIsShelfCoveredByLibrarySync(database, {}),
    )

    expect(isCovered).toBe(false)
  })
})
