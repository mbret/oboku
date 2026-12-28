import { createBookDefaults } from "@oboku/shared"
import { renderHook } from "@testing-library/react"
import { expect, it, onTestFinished } from "vitest"
import { openAppTestDatabase } from "../rxdb/appDatabase.fixture"
import { useAddTagToBook, useRemoveTagFromBook } from "./helpers"

it("saves every tag that one selection adds to a book and removes from it", async () => {
  const { database, wrapper } = await openAppTestDatabase()
  const book = await database.book.post({
    ...createBookDefaults(),
    tags: ["to-read"],
  })
  const { result, unmount } = renderHook(
    function useTagWrites() {
      return { add: useAddTagToBook(), remove: useRemoveTagFromBook() }
    },
    { wrapper },
  )
  onTestFinished(unmount)
  const { add, remove } = result.current

  await Promise.all([
    add.mutateAsync({ _id: book._id, tagId: "classic" }),
    add.mutateAsync({ _id: book._id, tagId: "favorite" }),
    remove.mutateAsync({ _id: book._id, tagId: "to-read" }),
  ])

  expect(book.getLatest().tags).toHaveLength(2)
  expect(new Set(book.getLatest().tags)).toEqual(
    new Set(["classic", "favorite"]),
  )
})
