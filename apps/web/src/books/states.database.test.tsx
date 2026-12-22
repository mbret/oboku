import { createBookDefaults } from "@oboku/shared"
import { renderHook } from "@testing-library/react"
import { describe, expect, it, onTestFinished, vi } from "vitest"
import { openAppTestDatabase } from "../rxdb/appDatabase.fixture"
import type { Database } from "../rxdb"
import { useDatabase, useReCreateDb } from "../rxdb/RxDbProvider"
import { useBookIdsByList } from "./states"

const bookOnShelves = (collections: string[], createdAt = 0) => ({
  ...createBookDefaults(),
  collections,
  createdAt,
})

describe("useBookIdsByList", () => {
  it("shows no book of the previous database once the database is created again", async () => {
    const { database: staleDatabase, wrapper } = await openAppTestDatabase()
    const staleBook = await staleDatabase.book.post(bookOnShelves(["shelf"]))
    const recordRender =
      vi.fn<
        (render: {
          database: Database | undefined
          bookIds: string[] | undefined
        }) => void
      >()
    const { result, unmount } = renderHook(
      function renderBookIdsOfDatabase() {
        const { db } = useDatabase()
        const { data: bookIds } = useBookIdsByList({
          field: "collections",
          id: "shelf",
        })

        recordRender({ database: db, bookIds })

        return useReCreateDb()
      },
      { wrapper },
    )
    onTestFinished(unmount)
    await vi.waitFor(function expectStaleBook() {
      expect(recordRender.mock.lastCall?.[0].bookIds).toEqual([staleBook._id])
    })

    const database = await result.current.mutateAsync({ overwrite: true })
    onTestFinished(async function removeDatabase() {
      await database.remove()
    })

    await vi.waitFor(function expectNoBookOfTheNewDatabase() {
      const lastRender = recordRender.mock.lastCall?.[0]

      expect(lastRender?.database).toBe(database)
      expect(lastRender?.bookIds).toEqual([])
    })
    const bookIdsOfNewDatabase = recordRender.mock.calls
      .map(([render]) => render)
      .filter((render) => render.database === database)
      .map(({ bookIds }) => bookIds)
    expect(bookIdsOfNewDatabase).not.toContainEqual([staleBook._id])
  })

  it("lists the books that list the shelf, oldest first, and follows a book that joins or leaves it", async () => {
    const { database, wrapper } = await openAppTestDatabase()
    const recentBook = await database.book.post(bookOnShelves(["shelf"], 2))
    const oldBook = await database.book.post(
      bookOnShelves(["other-shelf", "shelf"], 1),
    )
    const joiningBook = await database.book.post(
      bookOnShelves(["other-shelf"], 3),
    )

    const { result, unmount } = renderHook(
      function renderBookIdsOfShelf() {
        return useBookIdsByList({ field: "collections", id: "shelf" }).data
      },
      { wrapper },
    )
    onTestFinished(unmount)
    await vi.waitFor(function expectBooksOfShelf() {
      expect(result.current).toEqual([oldBook._id, recentBook._id])
    })

    await joiningBook.incrementalPatch({ collections: ["shelf"] })
    await oldBook.incrementalPatch({ collections: ["other-shelf"] })

    await vi.waitFor(function expectMovedBooks() {
      expect(result.current).toEqual([recentBook._id, joiningBook._id])
    })
  })

  it("keeps a protected book while the library is locked", async () => {
    const { database, wrapper } = await openAppTestDatabase()
    const protectedTag = await database.tag.insertSafe({
      name: "private",
      isProtected: true,
      books: [],
      createdAt: new Date().toISOString(),
      modifiedAt: null,
    })
    const protectedBook = await database.book.post({
      ...createBookDefaults(),
      tags: [protectedTag._id],
    })

    const { result, unmount } = renderHook(
      function renderBookIdsOfTag() {
        return useBookIdsByList({ field: "tags", id: protectedTag._id }).data
      },
      { wrapper },
    )
    onTestFinished(unmount)

    await vi.waitFor(function expectProtectedBookId() {
      expect(result.current).toEqual([protectedBook._id])
    })
  })

  it("follows a new id in the same render, without the books of the previous id", async () => {
    const { database, wrapper } = await openAppTestDatabase()
    const firstBook = await database.book.post(bookOnShelves(["first-shelf"]))
    const secondBook = await database.book.post(bookOnShelves(["second-shelf"]))

    const { result, rerender, unmount } = renderHook<
      string[] | undefined,
      { id: string | undefined }
    >(
      function renderBookIdsOfShelf({ id }) {
        return useBookIdsByList({ field: "collections", id }).data
      },
      { wrapper, initialProps: { id: "first-shelf" } },
    )
    onTestFinished(unmount)
    await vi.waitFor(function expectFirstBookId() {
      expect(result.current).toEqual([firstBook._id])
    })

    rerender({ id: "second-shelf" })
    expect(result.current).toEqual([secondBook._id])

    rerender({ id: undefined })
    expect(result.current).toBeUndefined()
  })
})
