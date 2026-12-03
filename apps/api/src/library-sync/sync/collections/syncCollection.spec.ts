import type { CollectionDocType } from "@oboku/shared"
import { describe, expect, it, vi } from "vitest"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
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

import { syncCollection } from "./syncCollection.js"

const duneFolder: SynchronizeAbleItem = {
  type: "folder",
  name: "Dune",
  modifiedAt: "2026-11-01T10:00:00.000Z",
  linkData: { fileId: "dune" },
}

const syncDuneFolder = ({
  candidates,
  storedCollections,
}: {
  candidates: CollectionDocType[]
  storedCollections: CollectionDocType[]
}) => {
  const { db, docsById } = createCollectionsDb(storedCollections)
  // updateCollection and repairCollectionBooks are mocked, so the collection
  // step reads nothing else from its context.
  const ctx = {
    dataSourceId: "library-sync",
    sourceType: "DRIVE",
    db,
    plugin: {
      getCollectionCandidatesForItem: async function findDuneCandidates() {
        return {
          collections: candidates.map((candidate) => ({
            ...candidate,
            isUsingSameSourceCredentials: true,
          })),
        }
      },
    },
    syncReport: new SyncReport("library-sync", "reader@example.com"),
  } as unknown as Context

  return { syncing: syncCollection({ ctx, item: duneFolder }), docsById }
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

  it("creates a collection that lists its library sync", async () => {
    const { syncing, docsById } = syncDuneFolder({
      candidates: [],
      storedCollections: [],
    })
    const { collectionId } = await syncing

    expect(docsById.get(collectionId)?.librarySyncIds).toEqual(["library-sync"])
  })
})
