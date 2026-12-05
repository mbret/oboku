import type { ShelfDocType } from "@oboku/shared"
import { describe, expect, it, onTestFinished, vi } from "vitest"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import { readCandidates, type SyncCandidates } from "../candidates.js"
import { SyncReport } from "../SyncReport.js"
import type { Context } from "../types.js"
import { shelfNamed, createShelvesDb } from "./shelvesDb.fixture.js"

vi.mock("./updateShelf.js", function mockUpdateShelf() {
  return { updateShelf: vi.fn() }
})

vi.mock("./repairShelfBooks.js", function mockRepairShelfBooks() {
  return { repairShelfBooks: vi.fn() }
})

import { repairShelfBooks } from "./repairShelfBooks.js"
import { syncShelf } from "./syncShelf.js"
import { updateShelf } from "./updateShelf.js"

const duneFolder: SynchronizeAbleItem = {
  type: "folder",
  name: "Dune",
  modifiedAt: "2026-11-01T10:00:00.000Z",
  linkData: { fileId: "dune" },
}

const createDuneFolderContext = (
  db: ReturnType<typeof createShelvesDb>["db"],
) =>
  // updateShelf and repairShelfBooks are mocked, so the shelf
  // step reads nothing else from its context.
  ({
    dataSourceId: "library-sync",
    sourceType: "DRIVE",
    db,
    plugin: {
      toShelfIdentity: function toDuneIdentity() {
        return {
          type: "DRIVE",
          data: { fileId: "dune" },
          isUsingSameSourceCredentials: true,
        }
      },
    },
    syncReport: new SyncReport("library-sync", "reader@example.com"),
  }) as unknown as Context

const syncDuneFolder = ({
  candidates,
  storedShelves,
  deletedIds,
}: {
  candidates: ShelfDocType[]
  storedShelves: ShelfDocType[]
  deletedIds?: string[]
}) => {
  const { db, docsById } = createShelvesDb(storedShelves, {
    deletedIds,
  })
  const ctx = createDuneFolderContext(db)
  const syncCandidates: Pick<SyncCandidates, "findShelves" | "setShelf"> = {
    findShelves: function findDuneCandidates() {
      return candidates.map((candidate) => ({
        ...candidate,
        isUsingSameSourceCredentials: true,
      }))
    },
    setShelf: vi.fn(),
  }

  return {
    syncing: syncShelf({
      ctx,
      item: duneFolder,
      candidates: syncCandidates,
    }),
    docsById,
    syncCandidates,
  }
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

  it("creates a shelf when the one it matched is deleted since the sync read it", async () => {
    const { syncing, docsById } = syncDuneFolder({
      candidates: [shelfNamed("dune")],
      storedShelves: [],
    })
    const { shelfId } = await syncing

    expect(shelfId).not.toBe("dune")
    expect(docsById.get(shelfId)?.librarySyncIds).toEqual(["library-sync"])
  })

  it("updates the live shelf when a shelf of the same folder is deleted since the sync read it", async () => {
    const liveDune = shelfNamed("dune-b")
    const { syncing } = syncDuneFolder({
      candidates: [shelfNamed("dune-a"), liveDune],
      storedShelves: [liveDune],
      deletedIds: ["dune-a"],
    })

    await expect(syncing).resolves.toEqual({
      shelfId: "dune-b",
      usesSameCredentials: true,
    })
  })

  it("finds the shelf that an earlier item of the run created, so a folder listed twice makes one shelf", async () => {
    const { db, docsById } = createShelvesDb([])
    const ctx = createDuneFolderContext(db)
    vi.mocked(updateShelf).mockClear()
    vi.mocked(repairShelfBooks).mockImplementation(
      async function readStoredShelf({ shelfId }) {
        return docsById.get(shelfId)
      },
    )
    onTestFinished(function resetShelfRepair() {
      vi.mocked(repairShelfBooks).mockReset()
    })
    const candidates = await readCandidates({ db, sourceType: "DRIVE" })

    const firstSync = await syncShelf({
      ctx,
      item: duneFolder,
      candidates,
    })
    const secondSync = await syncShelf({
      ctx,
      item: duneFolder,
      candidates,
    })

    expect(secondSync.shelfId).toBe(firstSync.shelfId)
    expect([...docsById.keys()]).toEqual([firstSync.shelfId])
    expect(updateShelf).toHaveBeenCalledOnce()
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
