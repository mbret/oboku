import { type BookDocType, createBookDefaults } from "@oboku/shared"
import { describe, expect, it, vi } from "vitest"
import type {
  CollectionCandidate,
  SynchronizeAbleItem,
} from "../../../plugins/types.js"
import { collectionNamed } from "../collections/collectionsDb.fixture.js"
import { SyncReport } from "../SyncReport.js"
import type { Context } from "../types.js"
import { synchronizeBookWithParentCollections } from "./synchronizeBookWithParentCollections.js"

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

const candidateNamed = (_id: string, books: string[]): CollectionCandidate => ({
  ...collectionNamed(_id, { books }),
  isUsingSameSourceCredentials: true,
})

const syncDuneInto = async (candidates: CollectionCandidate[]) => {
  const candidatesById = new Map(
    candidates.map((candidate) => [candidate._id, candidate]),
  )
  const bookLists = { add: vi.fn() }
  // synchronizeBookWithParentCollections reads the plugin, the database and
  // the sync report only.
  const context = {
    plugin: {
      getCollectionCandidatesForItem: async function findCollectionOfFolder(
        parent: SynchronizeAbleItem,
      ) {
        const candidate = candidatesById.get(parent.name)

        return { collections: candidate ? [candidate] : [] }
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

  await synchronizeBookWithParentCollections(
    dune,
    candidates.map(({ _id }) => folder(_id)),
    context,
    bookLists,
  )

  return { bookLists }
}

describe("synchronizeBookWithParentCollections", () => {
  it("joins the book to the parent collections that do not list it", async () => {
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
