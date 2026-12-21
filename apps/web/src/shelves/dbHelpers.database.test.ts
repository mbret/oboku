import { createBookDefaults } from "@oboku/shared"
import { firstValueFrom } from "rxjs"
import { describe, expect, it, onTestFinished, vi } from "vitest"
import { openTestDatabase } from "../rxdb/databases.fixture"
import {
  observeIdsOfBooksWithoutShelf,
  observeIsShelfCoveredByLibrarySync,
} from "./dbHelpers"

describe("observeIdsOfBooksWithoutShelf", () => {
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

    const bookIds = await firstValueFrom(
      observeIdsOfBooksWithoutShelf({ db: database, includeProtected: true }),
    )

    expect(bookIds.toSorted()).toEqual(
      [bookInNoShelf._id, bookOfMissingShelf._id].toSorted(),
    )
  })

  it("leaves out a book once its shelf reaches the device", async () => {
    const database = await openTestDatabase()
    const book = await database.book.post({
      ...createBookDefaults(),
      collections: ["shelf-not-received-yet"],
    })
    const onBookIds = vi.fn()
    const subscription = observeIdsOfBooksWithoutShelf({
      db: database,
      includeProtected: true,
    }).subscribe(onBookIds)
    onTestFinished(function stopObservingBooksWithoutShelf() {
      subscription.unsubscribe()
    })
    await vi.waitFor(function expectBookWithoutShelf() {
      expect(onBookIds).toHaveBeenLastCalledWith([book._id])
    })

    await database.obokucollection.insert({
      _id: "shelf-not-received-yet",
      _rev: "",
      rxdbMeta: { lwt: 0 },
      rx_model: "obokucollection",
      books: [],
      createdAt: new Date().toISOString(),
      modifiedAt: null,
    })

    await vi.waitFor(function expectNoBookWithoutShelf() {
      expect(onBookIds).toHaveBeenLastCalledWith([])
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
