import { createBookDefaults, ReadingStateState } from "@oboku/shared"
import { renderHook } from "@testing-library/react"
import { describe, expect, it, onTestFinished, vi } from "vitest"
import { openAppTestDatabase } from "../rxdb/appDatabase.fixture"
import { useShelves } from "./useShelves"

const createShelf = () => ({
  books: [],
  createdAt: new Date().toISOString(),
  modifiedAt: null,
})

describe("useShelves", () => {
  it("hides a shelf whose only book is not interested", async () => {
    const { database, wrapper } = await openAppTestDatabase()
    const shelfOfNotInterestedBook = await database.obokucollection.post(
      createShelf(),
    )
    const shelfOfInterestedBook = await database.obokucollection.post(
      createShelf(),
    )
    await database.book.post({
      ...createBookDefaults(),
      collections: [shelfOfNotInterestedBook._id],
      isNotInterested: true,
    })
    await database.book.post({
      ...createBookDefaults(),
      collections: [shelfOfInterestedBook._id],
    })

    const { result, unmount } = renderHook(
      function renderUseShelves() {
        return useShelves({ isNotInterested: "none" })
      },
      { wrapper },
    )
    onTestFinished(unmount)

    await vi.waitFor(function expectOnlyTheInterestedShelf() {
      expect(result.current.data?.map(({ _id }) => _id)).toEqual([
        shelfOfInterestedBook._id,
      ])
    })
  })

  it("hides a shelf while one of its books is protected, and shows it once the book leaves it", async () => {
    const { database, wrapper } = await openAppTestDatabase()
    const protectedTag = await database.tag.insertSafe({
      name: "private",
      isProtected: true,
      books: [],
      createdAt: new Date().toISOString(),
      modifiedAt: null,
    })
    const shelf = await database.obokucollection.post(createShelf())
    const protectedBook = await database.book.post({
      ...createBookDefaults(),
      collections: [shelf._id],
      tags: [protectedTag._id],
    })

    const { result, unmount } = renderHook(
      function renderUseShelves() {
        return useShelves()
      },
      { wrapper },
    )
    onTestFinished(unmount)

    await vi.waitFor(function expectNoShelf() {
      expect(result.current.data).toEqual([])
    })

    await protectedBook.incrementalPatch({ collections: [] })

    await vi.waitFor(function expectTheShelf() {
      expect(result.current.data?.map(({ _id }) => _id)).toEqual([shelf._id])
    })
  })

  it("reads the reading state of a shelf from the books that list it", async () => {
    const { database, wrapper } = await openAppTestDatabase()
    const finishedShelf = await database.obokucollection.post(createShelf())
    await database.obokucollection.post(createShelf())
    await database.book.post({
      ...createBookDefaults(),
      collections: [finishedShelf._id],
      readingStateCurrentState: ReadingStateState.Finished,
    })

    const { result, unmount } = renderHook(
      function renderUseShelves() {
        return useShelves({ readingState: "finished" })
      },
      { wrapper },
    )
    onTestFinished(unmount)

    await vi.waitFor(function expectOnlyTheFinishedShelf() {
      expect(result.current.data?.map(({ _id }) => _id)).toEqual([
        finishedShelf._id,
      ])
    })
  })
})
