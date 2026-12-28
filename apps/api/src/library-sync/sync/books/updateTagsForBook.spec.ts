import { beforeEach, describe, expect, it, vi } from "vitest"
import { SyncReport } from "../SyncReport.js"

const mocks = vi.hoisted(function createDbHelperMocks() {
  return {
    find: vi.fn(),
    addTagsToBookIfNotExist: vi.fn(),
  }
})

vi.mock(
  "../../../couch/dbHelpers.js",
  async function mockDbHelpers(importOriginal) {
    return {
      ...(await importOriginal<typeof import("../../../couch/dbHelpers.js")>()),
      find: mocks.find,
      addTagsToBookIfNotExist: mocks.addTagsToBookIfNotExist,
    }
  },
)

import { updateTagsForBook } from "./updateTagsForBook.js"

// updateTagsForBook passes the database to the mocked helpers only.
const db = {} as unknown as Parameters<typeof updateTagsForBook>[2]["db"]

const syncTags = (tagNames: string[], { tags }: { tags: string[] }) => {
  const syncReport = new SyncReport("library-sync", "reader@example.com")
  const addOrUpdateTagsToBook = vi.spyOn(syncReport, "addOrUpdateTagsToBook")
  const syncing = updateTagsForBook({ _id: "book-dune", tags }, tagNames, {
    db,
    syncReport,
  })

  return { syncing, addOrUpdateTagsToBook }
}

describe("updateTagsForBook", () => {
  beforeEach(() => {
    mocks.find.mockReset()
    mocks.addTagsToBookIfNotExist.mockReset()
  })

  it("fails when the book's new tags cannot be stored", async () => {
    const tagWriteFailure = new Error("CouchDB refused the write")
    mocks.find.mockResolvedValue([{ _id: "tag-secret" }])
    mocks.addTagsToBookIfNotExist.mockRejectedValue(tagWriteFailure)

    await expect(syncTags(["secret"], { tags: [] }).syncing).rejects.toBe(
      tagWriteFailure,
    )
  })

  it("writes nothing for a book that has every tag already", async () => {
    mocks.find.mockResolvedValue([
      { _id: "tag-classic" },
      { _id: "tag-secret" },
    ])

    await syncTags(["classic", "secret"], {
      tags: ["tag-classic", "tag-secret"],
    }).syncing

    expect(mocks.addTagsToBookIfNotExist).not.toHaveBeenCalled()
  })

  it("reports no tag when another write gave the book its tags first", async () => {
    mocks.find.mockResolvedValue([{ _id: "tag-classic" }])
    mocks.addTagsToBookIfNotExist.mockResolvedValue({
      appliedTagIds: ["tag-classic"],
      bookUpdated: null,
    })

    const { syncing, addOrUpdateTagsToBook } = syncTags(["classic"], {
      tags: [],
    })
    await syncing

    expect(addOrUpdateTagsToBook).not.toHaveBeenCalled()
  })

  it("reports only the live tags that the book did not have", async () => {
    mocks.find.mockResolvedValue([
      { _id: "tag-classic" },
      { _id: "tag-secret" },
      { _id: "tag-gone" },
    ])
    mocks.addTagsToBookIfNotExist.mockResolvedValue({
      appliedTagIds: ["tag-classic", "tag-secret"],
      bookUpdated: { ok: true, id: "book-dune", rev: "2-a" },
    })

    const { syncing, addOrUpdateTagsToBook } = syncTags(
      ["classic", "secret", "gone"],
      { tags: ["tag-secret"] },
    )
    await syncing

    expect(addOrUpdateTagsToBook).toHaveBeenCalledExactlyOnceWith({
      book: { _id: "book-dune", tags: ["tag-secret"] },
      tags: [{ _id: "tag-classic" }],
    })
  })
})
