import { describe, expect, it, vi } from "vitest"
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

describe("updateTagsForBook", () => {
  it("fails when the book's new tags cannot be stored", async () => {
    const tagWriteFailure = new Error("CouchDB refused the write")
    mocks.findOne.mockResolvedValue({ tags: [] })
    mocks.find.mockResolvedValue([{ _id: "tag-secret" }])
    mocks.addTagsToBookIfNotExist.mockRejectedValue(tagWriteFailure)
    // updateTagsForBook passes the database to the mocked helpers only.
    const db = {} as unknown as Parameters<typeof updateTagsForBook>[2]["db"]

    await expect(
      updateTagsForBook({ _id: "book-dune" }, ["secret"], {
        db,
        syncReport: new SyncReport("library-sync", "reader@example.com"),
        bookLists: {
          add: vi.fn(),
          close: vi.fn(async function closeBookLists() {}),
        },
      }),
    ).rejects.toBe(tagWriteFailure)
  })
})
