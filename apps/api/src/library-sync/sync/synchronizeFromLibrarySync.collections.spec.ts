import { describe, expect, it, vi } from "vitest"
import type { CoversService } from "../../covers/covers.service.js"
import { findNoMovedLinks } from "../../plugins/helpers.js"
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
    // The book and collection steps are mocked and the source finds no moved
    // book, so the sync reads no cover and nothing else from its context.
    {
      plugin: { findMovedLinks: findNoMovedLinks },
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

describe("synchronizeFromLibrarySync collections", () => {
  it("joins a book only to the folders above it that are collections", async () => {
    mocks.createOrUpdateBook.mockReset()
    mocks.syncCollection.mockReset()

    await syncTree([
      folder("A", [folder("B", [folder("C", [file("x.epub")])])]),
      file("top.epub"),
    ])

    expect(collectionNames()).toEqual(["A"])
    expect(collectionParentNamesOf("x.epub")).toEqual(["A"])
    expect(collectionParentNamesOf("top.epub")).toEqual([])
  })

  it("makes collections of the folders inside the folders stored as not a collection, and joins their books to them only", async () => {
    mocks.createOrUpdateBook.mockReset()
    mocks.syncCollection.mockReset()

    await syncTree([
      folder(
        "Koofr",
        [
          folder(
            "My Books",
            [folder("Dune", [file("Dune.epub")]), file("loose.epub")],
            ["no_collection"],
          ),
          folder("Comics", [file("Watchmen.cbz")]),
        ],
        ["no_collection"],
      ),
    ])

    expect(collectionNames()).toEqual(["Comics", "Dune"])
    expect(collectionParentNamesOf("Dune.epub")).toEqual(["Dune"])
    expect(collectionParentNamesOf("loose.epub")).toEqual([])
    expect(collectionParentNamesOf("Watchmen.cbz")).toEqual(["Comics"])
  })
})
