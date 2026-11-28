import { describe, expect, it } from "vitest"
import { openTestDatabase } from "./databases.fixture"

const tagNamed = (name: string) => ({
  name,
  isProtected: false,
  books: [],
  createdAt: new Date().toISOString(),
  modifiedAt: null,
})

describe("removing a tag", () => {
  it("removes it from the tags of the library syncs and keeps their other tags", async () => {
    const database = await openTestDatabase()
    const removedTag = await database.tag.insertSafe(tagNamed("fantasy"))
    const keptTag = await database.tag.insertSafe(tagNamed("comics"))
    const librarySync = await database.datasource.post({
      type: "dropbox",
      tags: [removedTag._id, keptTag._id],
      lastSyncedAt: null,
      syncStatus: null,
      createdAt: new Date().toISOString(),
      modifiedAt: null,
    })

    await removedTag.remove()

    const updatedLibrarySync = await database.datasource
      .findOne(librarySync._id)
      .exec()

    expect(updatedLibrarySync?.tags).toEqual([keptTag._id])
  })
})
