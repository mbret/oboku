import type { ShelfDocType } from "@oboku/shared"
import { describe, expect, it, vi } from "vitest"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import { SyncReport } from "../SyncReport.js"
import type { Context } from "../types.js"
import { shelfNamed, createShelvesDb } from "./shelvesDb.fixture.js"

vi.mock("./updateShelf.js", function mockUpdateShelf() {
  return { updateShelf: vi.fn() }
})

vi.mock("./repairShelfBooks.js", function mockRepairShelfBooks() {
  return { repairShelfBooks: vi.fn() }
})

import { syncShelf } from "./syncShelf.js"

const duneFolder: SynchronizeAbleItem = {
  type: "folder",
  name: "Dune",
  modifiedAt: "2026-11-01T10:00:00.000Z",
  linkData: { fileId: "dune" },
}

const syncDuneFolder = ({
  candidates,
  storedShelves,
}: {
  candidates: ShelfDocType[]
  storedShelves: ShelfDocType[]
}) => {
  const { db, docsById } = createShelvesDb(storedShelves)
  // updateShelf and repairShelfBooks are mocked, so the shelf
  // step reads nothing else from its context.
  const ctx = {
    dataSourceId: "library-sync",
    sourceType: "DRIVE",
    db,
    plugin: {
      getShelfCandidatesForItem: async function findDuneCandidates() {
        return {
          shelves: candidates.map((candidate) => ({
            ...candidate,
            isUsingSameSourceCredentials: true,
          })),
        }
      },
    },
    syncReport: new SyncReport("library-sync", "reader@example.com"),
  } as unknown as Context

  return { syncing: syncShelf({ ctx, item: duneFolder }), docsById }
}

describe("syncShelf", () => {
  it("adds its library sync to the shelf it matches and keeps the other library syncs", async () => {
    const dune = shelfNamed("dune", { librarySyncIds: ["other-sync"] })
    const { syncing, docsById } = syncDuneFolder({
      candidates: [dune],
      storedShelves: [dune],
    })

    await expect(syncing).resolves.toEqual({
      shelfId: "dune",
      usesSameCredentials: true,
    })
    expect(docsById.get("dune")?.librarySyncIds).toEqual([
      "other-sync",
      "library-sync",
    ])
  })

  it("adds its library sync once to a shelf that lists it since the match", async () => {
    const { syncing, docsById } = syncDuneFolder({
      candidates: [shelfNamed("dune")],
      storedShelves: [shelfNamed("dune", { librarySyncIds: ["library-sync"] })],
    })
    await syncing

    expect(docsById.get("dune")?.librarySyncIds).toEqual(["library-sync"])
  })

  it("creates a shelf that lists its library sync", async () => {
    const { syncing, docsById } = syncDuneFolder({
      candidates: [],
      storedShelves: [],
    })
    const { shelfId } = await syncing

    expect(docsById.get(shelfId)?.librarySyncIds).toEqual(["library-sync"])
  })
})
