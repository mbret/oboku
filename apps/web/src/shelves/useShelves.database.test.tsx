import { createBookDefaults } from "@oboku/shared"
import { renderHook } from "@testing-library/react"
import { describe, expect, it, onTestFinished, vi } from "vitest"
import { openAppTestDatabase } from "../rxdb/appDatabase.fixture"
import { useShelves } from "./useShelves"

describe("useShelves", () => {
  it("hides a shelf whose only held book is not interested, even when it lists the id of a missing book", async () => {
    const { database, wrapper } = await openAppTestDatabase()
    const notInterestedBook = await database.book.post({
      ...createBookDefaults(),
      isNotInterested: true,
    })
    const interestedBook = await database.book.post(createBookDefaults())
    await database.obokucollection.post({
      books: [notInterestedBook._id, "deleted-book"],
      createdAt: new Date().toISOString(),
      modifiedAt: null,
    })
    const shelfOfInterestedBook = await database.obokucollection.post({
      books: [interestedBook._id],
      createdAt: new Date().toISOString(),
      modifiedAt: null,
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
})
