import { createBookDefaults } from "@oboku/shared"
import { renderHook } from "@testing-library/react"
import { expect, it, onTestFinished } from "vitest"
import { useAddShelfToBook } from "../books/helpers"
import { openAppTestDatabase } from "../rxdb/appDatabase.fixture"
import { useUpdateShelfBooks } from "./useUpdateShelfBooks"

it("puts a book on a shelf without writing the shelf, so two devices never write the same document", async () => {
  const { database, wrapper } = await openAppTestDatabase()
  const shelf = await database.obokucollection.post({
    books: [],
    createdAt: new Date().toISOString(),
    modifiedAt: null,
  })
  const book = await database.book.post(createBookDefaults())
  const { result, unmount } = renderHook(() => useAddShelfToBook(), { wrapper })
  onTestFinished(unmount)

  await result.current.mutateAsync({ _id: book._id, shelfId: shelf._id })

  expect(book.getLatest().collections).toEqual([shelf._id])
  expect(shelf.getLatest().revision).toBe(shelf.revision)
})

it("updates every book of a shelf and no other book", async () => {
  const { database, wrapper } = await openAppTestDatabase()
  const [firstBook, secondBook, bookOfOtherShelf] = await Promise.all(
    [["shelf"], ["other-shelf", "shelf"], ["other-shelf"]].map(
      function postBookOnShelves(collections) {
        return database.book.post({ ...createBookDefaults(), collections })
      },
    ),
  )
  const { result, unmount } = renderHook(useUpdateShelfBooks, { wrapper })
  onTestFinished(unmount)

  await result.current.mutateAsync({
    id: "shelf",
    updateObj: { $set: { isNotInterested: true } },
  })

  expect(firstBook?.getLatest().isNotInterested).toBe(true)
  expect(secondBook?.getLatest().isNotInterested).toBe(true)
  expect(bookOfOtherShelf?.getLatest().isNotInterested).toBeFalsy()
})
