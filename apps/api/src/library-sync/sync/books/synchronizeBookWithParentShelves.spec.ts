import { type BookDocType, createBookDefaults } from "@oboku/shared"
import { describe, expect, it, vi } from "vitest"
import type { SynchronizeAbleItem } from "../../../integrations/plugins/types.js"
import type { StoredShelf } from "../candidates.js"
import { shelfNamed } from "../shelves/shelvesDb.fixture.js"
import { SyncReport } from "../SyncReport.js"
import type { Context } from "../types.js"
import { synchronizeBookWithParentShelves } from "./synchronizeBookWithParentShelves.js"

const dune: BookDocType = {
  ...createBookDefaults(),
  _id: "book-dune",
  _rev: "1-a",
  rxdbMeta: { lwt: 0 },
  rx_model: "book",
}

const folder = (name: string): SynchronizeAbleItem => ({
  type: "folder",
  name,
  modifiedAt: "2026-11-01T10:00:00.000Z",
  linkData: { fileId: name },
  items: [],
})

const syncDuneInto = async (
  shelfByFolderName: Record<string, StoredShelf | undefined>,
  { collections = [] }: { collections?: string[] } = {},
) => {
  const book = { ...dune, collections }
  const writeBook = vi.fn(async function writeDune() {
    return { ok: true, id: dune._id, rev: "2-a" }
  })
  // synchronizeBookWithParentShelves reads the plugin, the database and
  // the sync report only.
  const context = {
    plugin: {
      toShelfIdentity: function toFolderIdentity(parent: SynchronizeAbleItem) {
        return {
          type: "DRIVE",
          data: { fileId: parent.name },
          isUsingSameSourceCredentials: true,
        }
      },
    },
    db: {
      get: async function readDune() {
        return structuredClone(book)
      },
      insert: writeBook,
    },
    syncReport: new SyncReport("library-sync", "reader@example.com"),
  } as unknown as Context

  await synchronizeBookWithParentShelves(
    book,
    Object.keys(shelfByFolderName).map(folder),
    context,
    {
      candidates: {
        findShelves: async function findShelfOfEachFolder(identities) {
          return identities.flatMap(function toShelfMatch(identity) {
            const folderName =
              identity?.type === "DRIVE" ? identity.data.fileId : undefined
            const shelf =
              folderName === undefined
                ? undefined
                : shelfByFolderName[folderName]

            return shelf ? [{ shelf, isUsingSameSourceCredentials: true }] : []
          })
        },
      },
    },
  )

  return { report: context.syncReport.prepare().report, writeBook }
}

describe("synchronizeBookWithParentShelves", () => {
  it("adds to the book the parent shelves that it does not list, and reports each new pair", async () => {
    const { report, writeBook } = await syncDuneInto(
      { Dune: shelfNamed("Dune"), "Sci-Fi": shelfNamed("Sci-Fi") },
      { collections: ["Favorites", "Sci-Fi"] },
    )

    expect(writeBook).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ collections: ["Favorites", "Sci-Fi", "Dune"] }),
    )
    expect(
      report.map(({ id, linkedTo }) => [id, linkedTo?.map(({ id }) => id)]),
    ).toEqual([
      ["book-dune", ["Dune"]],
      ["Dune", ["book-dune"]],
    ])
  })

  it("writes nothing for a book that lists every parent shelf", async () => {
    const { report, writeBook } = await syncDuneInto(
      { Dune: shelfNamed("Dune") },
      { collections: ["Dune"] },
    )

    expect(writeBook).not.toHaveBeenCalled()
    expect(report).toEqual([])
  })

  it("joins no shelf for a parent that the lookup finds none for", async () => {
    const { writeBook } = await syncDuneInto({
      Dune: shelfNamed("Dune"),
      "Sci-Fi": undefined,
    })

    expect(writeBook).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ collections: ["Dune"] }),
    )
  })
})
