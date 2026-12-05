import { type BookDocType, createBookDefaults } from "@oboku/shared"
import { describe, expect, it, vi } from "vitest"
import type {
  ShelfCandidate,
  SynchronizeAbleItem,
} from "../../../plugins/types.js"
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

const syncDuneInto = async (candidates: ShelfCandidate[]) => {
  const candidatesById = new Map(
    candidates.map((candidate) => [candidate._id, candidate]),
  )
  const bookLists = { add: vi.fn() }
  // synchronizeBookWithParentShelves reads the plugin, the database and
  // the sync report only.
  const context = {
    plugin: {
      getShelfCandidatesForItem: async function findShelfOfFolder(
        parent: SynchronizeAbleItem,
      ) {
        const candidate = candidatesById.get(parent.name)

        return { shelves: candidate ? [candidate] : [] }
      },
    },
    db: {
      find: async function findDune() {
        return { docs: [structuredClone(dune)], bookmark: "last-page" }
      },
      get: async function readDune() {
        return structuredClone(dune)
      },
      insert: async function writeDune() {
        return { ok: true, id: dune._id, rev: "2-a" }
      },
    },
    syncReport: new SyncReport("library-sync", "reader@example.com"),
  } as unknown as Context

  await synchronizeBookWithParentShelves(
    dune,
    candidates.map(({ _id }) => folder(_id)),
    context,
    bookLists,
  )

  return { bookLists }
}

describe("synchronizeBookWithParentShelves", () => {
  it("joins the book to the parent shelves that do not list it", async () => {
    const { bookLists } = await syncDuneInto([
      candidateNamed("Dune", []),
      candidateNamed("Sci-Fi", ["book-dune"]),
    ])

    expect(bookLists.add).toHaveBeenCalledExactlyOnceWith({
      rx_model: "obokucollection",
      listId: "Dune",
      bookId: "book-dune",
    })
  })
})
