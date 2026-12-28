import { createBookDefaults } from "@oboku/shared"
import { renderHook } from "@testing-library/react"
import { describe, expect, it, onTestFinished, vi } from "vitest"
import { openAppTestDatabase } from "../../rxdb/appDatabase.fixture"
import { useShelfBookIds } from "../../shelves/useShelfBookIds"
import { useLibraryShelves } from "./useLibraryShelves"

const BOOKS_WITHOUT_SHELF_ID = "books-without-shelf"

vi.mock("../../config/useConfig", function mockConfig() {
  return {
    useConfig: () => ({ data: { SHELF_EMPTY_ID: "books-without-shelf" } }),
  }
})

describe("useLibraryShelves", () => {
  it("puts the virtual shelf of the books without a shelf first, until every book has a shelf", async () => {
    const { database, wrapper } = await openAppTestDatabase()
    const shelf = await database.obokucollection.post({
      books: [],
      createdAt: new Date().toISOString(),
      modifiedAt: null,
    })
    const book = await database.book.post(createBookDefaults())

    const { result, unmount } = renderHook(
      function renderLibraryShelves() {
        return {
          shelfIds: useLibraryShelves().data,
          idsOfBooksWithoutShelf: useShelfBookIds(BOOKS_WITHOUT_SHELF_ID).data,
        }
      },
      { wrapper },
    )
    onTestFinished(unmount)

    await vi.waitFor(function expectVirtualShelfWithTheBook() {
      expect(result.current).toEqual({
        shelfIds: [BOOKS_WITHOUT_SHELF_ID, shelf._id],
        idsOfBooksWithoutShelf: [book._id],
      })
    })

    await book.incrementalPatch({ collections: [shelf._id] })

    await vi.waitFor(function expectOnlyTheShelf() {
      expect(result.current).toEqual({
        shelfIds: [shelf._id],
        idsOfBooksWithoutShelf: [],
      })
    })
  })
})
