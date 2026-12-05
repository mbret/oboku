import { type BookDocType, createBookDefaults } from "@oboku/shared"
import { describe, expect, it, vi } from "vitest"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import type { ShelfCandidate } from "../candidates.js"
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

const candidateNamed = (_id: string, books: string[]): ShelfCandidate => ({
  ...shelfNamed(_id, { books }),
  isUsingSameSourceCredentials: true,
})

const syncDuneInto = async (
  shelvesByFolderName: Record<string, ShelfCandidate[]>,
  { deletedShelfIds = [] }: { deletedShelfIds?: string[] } = {},
) => {
  const bookLists = { add: vi.fn() }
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
        return structuredClone(dune)
      },
      insert: writeBook,
      fetchRevs: async function fetchRevisions({ keys }: { keys: string[] }) {
        return {
          rows: keys.map(function toRevisionRow(key) {
            const isDeleted = deletedShelfIds.includes(key)

            return { id: key, key, value: { rev: "1-a", deleted: isDeleted } }
          }),
        }
      },
    },
    syncReport: new SyncReport("library-sync", "reader@example.com"),
  } as unknown as Context

  await synchronizeBookWithParentShelves(
    dune,
    Object.keys(shelvesByFolderName).map(folder),
    context,
    {
      bookLists,
      candidates: {
        findShelves: function findShelvesOfFolder(identity) {
          const folderName =
            identity?.type === "DRIVE" ? identity.data.fileId : undefined

          return (folderName && shelvesByFolderName[folderName]) || []
        },
      },
    },
  )

  return { bookLists, writeBook }
}

describe("synchronizeBookWithParentShelves", () => {
  it("joins the book to the parent shelves that do not list it", async () => {
    const { bookLists } = await syncDuneInto({
      Dune: [candidateNamed("Dune", [])],
      "Sci-Fi": [candidateNamed("Sci-Fi", ["book-dune"])],
    })

    expect(bookLists.add).toHaveBeenCalledExactlyOnceWith({
      rx_model: "obokucollection",
      listId: "Dune",
      bookId: "book-dune",
    })
  })

  it("joins no parent shelf deleted since the sync read it", async () => {
    const { bookLists, writeBook } = await syncDuneInto(
      {
        Dune: [candidateNamed("Dune", [])],
        "Sci-Fi": [candidateNamed("Sci-Fi", [])],
      },
      { deletedShelfIds: ["Sci-Fi"] },
    )

    expect(bookLists.add).toHaveBeenCalledExactlyOnceWith({
      rx_model: "obokucollection",
      listId: "Dune",
      bookId: "book-dune",
    })
    expect(writeBook).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ collections: ["Dune"] }),
    )
  })

  it("joins the live shelf of a parent when another shelf of it is deleted since the sync read it", async () => {
    const { bookLists } = await syncDuneInto(
      { Dune: [candidateNamed("dune-a", []), candidateNamed("dune-b", [])] },
      { deletedShelfIds: ["dune-a"] },
    )

    expect(bookLists.add).toHaveBeenCalledExactlyOnceWith({
      rx_model: "obokucollection",
      listId: "dune-b",
      bookId: "book-dune",
    })
  })
})
