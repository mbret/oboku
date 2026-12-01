import { describe, expect, it, vi } from "vitest"
import type { CoversService } from "../../covers/covers.service.js"
import type { SynchronizeAbleItem } from "../../plugins/types.js"
import { SyncReport } from "./SyncReport.js"
import type { Context } from "./types.js"

const mocks = vi.hoisted(function createSyncMocks() {
  return { createOrUpdateBook: vi.fn(), syncCollection: vi.fn() }
})

vi.mock("./books/createOrUpdateBook.js", function mockCreateOrUpdateBook() {
  return { createOrUpdateBook: mocks.createOrUpdateBook }
})

vi.mock("./collections/syncCollection.js", function mockSyncCollection() {
  return { syncCollection: mocks.syncCollection }
})

import { synchronizeFromLibrarySync } from "./synchronizeFromLibrarySync.js"

const modifiedAt = "2026-11-01T10:00:00.000Z"

const file = (name: string): SynchronizeAbleItem => ({
  type: "file",
  name,
  modifiedAt,
  linkData: { fileId: name },
})

const folder = (
  name: string,
  items: SynchronizeAbleItem[],
  directives?: string[],
): SynchronizeAbleItem => ({
  type: "folder",
  name,
  modifiedAt,
  linkData: { fileId: name },
  items,
  ...(directives ? { directives } : {}),
})

const syncTree = (items: SynchronizeAbleItem[]) =>
  synchronizeFromLibrarySync(
    { items },
    // The book and collection steps are mocked, so the sync reads no cover
    // and nothing else from its context.
    {
      syncReport: new SyncReport("library-sync", "reader@example.com"),
    } as unknown as Context,
    {} as unknown as CoversService,
  )

const collectionNames = () =>
  mocks.syncCollection.mock.calls.map(([{ item }]) => item.name).toSorted()

const collectionParentNamesOf = (bookName: string) =>
  mocks.createOrUpdateBook.mock.calls
    .find(([{ item }]) => item.name === bookName)?.[0]
    .collectionParents.map((parent: SynchronizeAbleItem) => parent.name)

describe("synchronizeFromLibrarySync with a root", () => {
  it("makes collections of the folders inside a root, and joins its books to them only", async () => {
    mocks.createOrUpdateBook.mockReset()
    mocks.syncCollection.mockReset()

    await syncTree([
      folder("Koofr", [
        folder("Books", [folder("Dune", [file("Dune.epub")])], ["root"]),
        folder("Comics", [file("Watchmen.cbz")]),
      ]),
    ])

    expect(collectionNames()).toEqual(["Comics", "Dune"])
    expect(collectionParentNamesOf("Dune.epub")).toEqual(["Dune"])
    expect(collectionParentNamesOf("Watchmen.cbz")).toEqual(["Comics"])
  })

  it("reads a root from the name of a folder", async () => {
    mocks.createOrUpdateBook.mockReset()
    mocks.syncCollection.mockReset()

    await syncTree([
      folder("Books [oboku~root]", [folder("Dune", [file("Dune.epub")])]),
    ])

    expect(collectionNames()).toEqual(["Dune"])
    expect(collectionParentNamesOf("Dune.epub")).toEqual(["Dune"])
  })
})
