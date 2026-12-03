import { beforeEach, describe, expect, it, vi } from "vitest"
import { SyncReport } from "../SyncReport.js"

const mocks = vi.hoisted(function createDbHelperMocks() {
  return {
    findOne: vi.fn(),
    find: vi.fn(),
    addTagsToBookIfNotExist: vi.fn(),
  }
})

vi.mock(
  "../../../couch/dbHelpers.js",
  async function mockDbHelpers(importOriginal) {
    return {
      ...(await importOriginal<typeof import("../../../couch/dbHelpers.js")>()),
      findOne: mocks.findOne,
      find: mocks.find,
      addTagsToBookIfNotExist: mocks.addTagsToBookIfNotExist,
    }
  },
)

import { updateTagsForBook } from "./updateTagsForBook.js"

// updateTagsForBook passes the database to the mocked helpers only.
const db = {} as unknown as Parameters<typeof updateTagsForBook>[2]["db"]

const syncTags = (tagNames: string[]) => {
  const bookLists = { add: vi.fn() }
  const syncing = updateTagsForBook({ _id: "book-dune" }, tagNames, {
    db,
    syncReport: new SyncReport("library-sync", "reader@example.com"),
    bookLists,
  })

  return { syncing, bookLists }
}

describe("updateTagsForBook", () => {
  beforeEach(() => {
    mocks.findOne.mockReset()
    mocks.find.mockReset()
    mocks.addTagsToBookIfNotExist.mockReset()
  })

  it("fails when the book's new tags cannot be stored", async () => {
    const tagWriteFailure = new Error("CouchDB refused the write")
    mocks.findOne.mockResolvedValue({ tags: [] })
    mocks.find.mockResolvedValue([{ _id: "tag-secret" }])
    mocks.addTagsToBookIfNotExist.mockRejectedValue(tagWriteFailure)

    await expect(syncTags(["secret"]).syncing).rejects.toBe(tagWriteFailure)
  })

  it("joins the book to the tags it has already, without writing the book", async () => {
    mocks.findOne.mockResolvedValue({ tags: ["tag-classic", "tag-secret"] })
    mocks.find.mockResolvedValue([
      { _id: "tag-classic" },
      { _id: "tag-secret" },
    ])

    const { syncing, bookLists } = syncTags(["classic", "secret"])
    await syncing

    expect(mocks.addTagsToBookIfNotExist).not.toHaveBeenCalled()
    expect(bookLists.add.mock.calls).toEqual([
      [{ rx_model: "tag", listId: "tag-classic", bookId: "book-dune" }],
      [{ rx_model: "tag", listId: "tag-secret", bookId: "book-dune" }],
    ])
  })

  it("joins the book only to the live tags it gets", async () => {
    mocks.findOne.mockResolvedValue({ tags: [] })
    mocks.find.mockResolvedValue([{ _id: "tag-classic" }, { _id: "tag-gone" }])
    mocks.addTagsToBookIfNotExist.mockResolvedValue({
      appliedTagIds: ["tag-classic"],
      bookUpdated: { ok: true, id: "book-dune", rev: "2-a" },
    })

    const { syncing, bookLists } = syncTags(["classic", "gone"])
    await syncing

    expect(bookLists.add).toHaveBeenCalledExactlyOnceWith({
      rx_model: "tag",
      listId: "tag-classic",
      bookId: "book-dune",
    })
  })
})
