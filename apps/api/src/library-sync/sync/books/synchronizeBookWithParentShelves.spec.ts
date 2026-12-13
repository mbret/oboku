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
    },
    syncReport: new SyncReport("library-sync", "reader@example.com"),
  } as unknown as Context

  await synchronizeBookWithParentShelves(
    dune,
    Object.keys(shelfByFolderName).map(folder),
    context,
    {
      bookLists,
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

  return { bookLists, writeBook }
}

describe("synchronizeBookWithParentShelves", () => {
  it("joins the book to the parent shelves that do not list it", async () => {
    const { bookLists } = await syncDuneInto({
      Dune: shelfNamed("Dune"),
      "Sci-Fi": shelfNamed("Sci-Fi", { books: ["book-dune"] }),
    })

    expect(bookLists.add).toHaveBeenCalledExactlyOnceWith({
      rx_model: "obokucollection",
      listId: "Dune",
      bookId: "book-dune",
    })
  })

  it("joins no shelf for a parent that the lookup finds none for", async () => {
    const { bookLists, writeBook } = await syncDuneInto({
      Dune: shelfNamed("Dune"),
      "Sci-Fi": undefined,
    })

    expect(bookLists.add).toHaveBeenCalledExactlyOnceWith({
      rx_model: "obokucollection",
      listId: "Dune",
      bookId: "book-dune",
    })
    expect(writeBook).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ collections: ["Dune"] }),
    )
  })
})
