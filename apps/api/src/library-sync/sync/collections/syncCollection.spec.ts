import type { CollectionDocType } from "@oboku/shared"
import { describe, expect, it, onTestFinished, vi } from "vitest"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import { readCandidates, type SyncCandidates } from "../candidates.js"
import { SyncReport } from "../SyncReport.js"
import type { Context } from "../types.js"
import {
  collectionNamed,
  createCollectionsDb,
} from "./collectionsDb.fixture.js"

vi.mock("./updateCollection.js", function mockUpdateCollection() {
  return { updateCollection: vi.fn() }
})

vi.mock("./repairCollectionBooks.js", function mockRepairCollectionBooks() {
  return { repairCollectionBooks: vi.fn() }
})

import { repairCollectionBooks } from "./repairCollectionBooks.js"
import { syncCollection } from "./syncCollection.js"
import { updateCollection } from "./updateCollection.js"

const duneFolder: SynchronizeAbleItem = {
  type: "folder",
  name: "Dune",
  modifiedAt: "2026-11-01T10:00:00.000Z",
  linkData: { fileId: "dune" },
}

const createDuneFolderContext = (
  db: ReturnType<typeof createCollectionsDb>["db"],
) =>
  // updateCollection and repairCollectionBooks are mocked, so the collection
  // step reads nothing else from its context.
  ({
    dataSourceId: "library-sync",
    sourceType: "DRIVE",
    db,
    plugin: {
      toCollectionIdentity: function toDuneIdentity() {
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
  storedCollections,
  deletedIds,
}: {
  candidates: CollectionDocType[]
  storedCollections: CollectionDocType[]
  deletedIds?: string[]
}) => {
  const { db, docsById } = createCollectionsDb(storedCollections, {
    deletedIds,
  })
  const ctx = createDuneFolderContext(db)
  const syncCandidates: Pick<
    SyncCandidates,
    "findCollections" | "setCollection"
  > = {
    findCollections: function findDuneCandidates() {
      return candidates.map((candidate) => ({
        ...candidate,
        isUsingSameSourceCredentials: true,
      }))
    },
    setCollection: vi.fn(),
  }

  return {
    syncing: syncCollection({
      ctx,
      item: duneFolder,
      candidates: syncCandidates,
    }),
    docsById,
    syncCandidates,
  }
}

describe("syncCollection", () => {
  it("adds its library sync to the collection it matches and keeps the other library syncs", async () => {
    const dune = collectionNamed("dune", { librarySyncIds: ["other-sync"] })
    const { syncing, docsById } = syncDuneFolder({
      candidates: [dune],
      storedCollections: [dune],
    })

    await expect(syncing).resolves.toEqual({
      collectionId: "dune",
      usesSameCredentials: true,
    })
    expect(docsById.get("dune")?.librarySyncIds).toEqual([
      "other-sync",
      "library-sync",
    ])
  })

  it("adds its library sync once to a collection that lists it since the match", async () => {
    const { syncing, docsById } = syncDuneFolder({
      candidates: [collectionNamed("dune")],
      storedCollections: [
        collectionNamed("dune", { librarySyncIds: ["library-sync"] }),
      ],
    })
    await syncing

    expect(docsById.get("dune")?.librarySyncIds).toEqual(["library-sync"])
  })

  it("creates a collection when the one it matched is deleted since the sync read it", async () => {
    const { syncing, docsById } = syncDuneFolder({
      candidates: [collectionNamed("dune")],
      storedCollections: [],
    })
    const { collectionId } = await syncing

    expect(collectionId).not.toBe("dune")
    expect(docsById.get(collectionId)?.librarySyncIds).toEqual(["library-sync"])
  })

  it("updates the live collection when a collection of the same folder is deleted since the sync read it", async () => {
    const liveDune = collectionNamed("dune-b")
    const { syncing } = syncDuneFolder({
      candidates: [collectionNamed("dune-a"), liveDune],
      storedCollections: [liveDune],
      deletedIds: ["dune-a"],
    })

    await expect(syncing).resolves.toEqual({
      collectionId: "dune-b",
      usesSameCredentials: true,
    })
  })

  it("finds the collection that an earlier item of the run created, so a folder listed twice makes one collection", async () => {
    const { db, docsById } = createCollectionsDb([])
    const ctx = createDuneFolderContext(db)
    vi.mocked(updateCollection).mockClear()
    vi.mocked(repairCollectionBooks).mockImplementation(
      async function readStoredCollection({ collectionId }) {
        return docsById.get(collectionId)
      },
    )
    onTestFinished(function resetCollectionRepair() {
      vi.mocked(repairCollectionBooks).mockReset()
    })
    const candidates = await readCandidates({ db, sourceType: "DRIVE" })

    const firstSync = await syncCollection({
      ctx,
      item: duneFolder,
      candidates,
    })
    const secondSync = await syncCollection({
      ctx,
      item: duneFolder,
      candidates,
    })

    expect(secondSync.collectionId).toBe(firstSync.collectionId)
    expect([...docsById.keys()]).toEqual([firstSync.collectionId])
    expect(updateCollection).toHaveBeenCalledOnce()
  })

  it("creates a collection that lists its library sync", async () => {
    const { syncing, docsById } = syncDuneFolder({
      candidates: [],
      storedCollections: [],
    })
    const { collectionId } = await syncing

    expect(docsById.get(collectionId)?.librarySyncIds).toEqual(["library-sync"])
  })
})
