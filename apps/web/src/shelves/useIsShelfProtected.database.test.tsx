import { createBookDefaults } from "@oboku/shared"
import { renderHook } from "@testing-library/react"
import { expect, it, onTestFinished, vi } from "vitest"
import { openAppTestDatabase } from "../rxdb/appDatabase.fixture"
import { useIsShelfProtected } from "./useIsShelfProtected"

it("protects only the shelf of a book that carries a protected tag", async () => {
  const { database, wrapper } = await openAppTestDatabase()
  const protectedTag = await database.tag.insertSafe({
    name: "private",
    isProtected: true,
    books: [],
    createdAt: new Date().toISOString(),
    modifiedAt: null,
  })
  await database.book.post({
    ...createBookDefaults(),
    collections: ["private-shelf"],
    tags: [protectedTag._id],
  })
  await database.book.post({
    ...createBookDefaults(),
    collections: ["other-shelf"],
  })

  const { result, unmount } = renderHook(
    function renderShelfProtection() {
      return {
        privateShelf: useIsShelfProtected({ _id: "private-shelf" }).data,
        otherShelf: useIsShelfProtected({ _id: "other-shelf" }).data,
        noShelf: useIsShelfProtected(undefined).data,
      }
    },
    { wrapper },
  )
  onTestFinished(unmount)

  await vi.waitFor(function expectProtectionOfEachShelf() {
    expect(result.current).toEqual({
      privateShelf: true,
      otherShelf: false,
      noShelf: undefined,
    })
  })
})
