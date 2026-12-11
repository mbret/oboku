import { renderHook } from "@testing-library/react"
import { describe, expect, it, onTestFinished } from "vitest"
import { openAppTestDatabase } from "../rxdb/appDatabase.fixture"
import { useRemoveShelf } from "./useRemoveShelf"

const koofrFolder: {
  linkType: "koofr"
  linkData: { connectorId: string; mountId: string; filePath: string }
} = {
  linkType: "koofr",
  linkData: { connectorId: "koofr", mountId: "place", filePath: "/Comics" },
}

const directivesAt = (filePath: string, directives: string[]) => ({
  target: { connectorId: "koofr", mountId: "place", filePath },
  directives,
})

const mangaIgnored = directivesAt("/Manga", ["ignore"])

const openDatabaseWithCoveredShelf = async () => {
  const { database, wrapper } = await openAppTestDatabase()
  const librarySyncFields = {
    tags: [],
    lastSyncedAt: null,
    syncStatus: null,
    createdAt: new Date().toISOString(),
    modifiedAt: null,
  }
  const koofrLibrarySync = await database.datasource.post({
    ...librarySyncFields,
    type: "koofr",
    data_v2: { connectorId: "koofr", everything: true },
    directives: [mangaIgnored, directivesAt("/Comics", ["tags~manga"])],
  })
  const driveLibrarySync = await database.datasource.post({
    ...librarySyncFields,
    type: "DRIVE",
    data_v2: { items: ["root"] },
  })
  const shelf = await database.obokucollection.post({
    ...koofrFolder,
    librarySyncIds: [koofrLibrarySync._id, "removed-library-sync"],
    books: [],
    createdAt: new Date().toISOString(),
    modifiedAt: null,
  })
  const { result, unmount } = renderHook(useRemoveShelf, { wrapper })
  onTestFinished(unmount)

  return {
    database,
    koofrLibrarySync,
    driveLibrarySync,
    shelf,
    removeShelf: result.current.mutateAsync,
  }
}

describe("useRemoveShelf", () => {
  it("stores the not-shelf directive for the shelf's item in each library sync that covers the shelf, with its other directives, then removes the shelf", async () => {
    const { database, koofrLibrarySync, driveLibrarySync, shelf, removeShelf } =
      await openDatabaseWithCoveredShelf()

    await removeShelf({ _id: shelf._id, storeNotShelfDirective: true })

    const librarySyncsById = await database.datasource
      .findByIds([koofrLibrarySync._id, driveLibrarySync._id])
      .exec()

    expect(librarySyncsById.get(koofrLibrarySync._id)?.directives).toEqual([
      mangaIgnored,
      directivesAt("/Comics", ["not-shelf", "tags~manga"]),
    ])
    expect(librarySyncsById.get(driveLibrarySync._id)?.directives).toBe(
      undefined,
    )
    expect(await database.obokucollection.findOne(shelf._id).exec()).toBeNull()
  })

  it("leaves the library syncs as they are when the user stores no directive", async () => {
    const { database, koofrLibrarySync, shelf, removeShelf } =
      await openDatabaseWithCoveredShelf()

    await removeShelf({ _id: shelf._id })

    const storedLibrarySync = await database.datasource
      .findOne(koofrLibrarySync._id)
      .exec()

    expect(storedLibrarySync?.directives).toEqual(koofrLibrarySync.directives)
    expect(await database.obokucollection.findOne(shelf._id).exec()).toBeNull()
  })
})
