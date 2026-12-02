import type { CollectionDocType } from "@oboku/shared"
import type nano from "nano"
import { of } from "rxjs"
import { describe, expect, it, vi } from "vitest"
import type { CoversService } from "../../../covers/covers.service.js"
import { collectionNamed } from "../../../library-sync/sync/collections/collectionsDb.fixture.js"
import type { PluginsService } from "../../../plugins/plugins.service.js"

const mocks = vi.hoisted(function createRefreshMocks() {
  return {
    atomicUpdate: vi.fn(),
    fetchMetadata: vi.fn(),
    findOne: vi.fn(),
  }
})

vi.mock(
  "../../../couch/dbHelpers.js",
  async function mockDbHelpers(importOriginal) {
    return {
      ...(await importOriginal<typeof import("../../../couch/dbHelpers.js")>()),
      atomicUpdate: mocks.atomicUpdate,
    }
  },
)

vi.mock("../../../couch/findOne.js", function mockFindOne() {
  return { findOne: mocks.findOne }
})

vi.mock("../../../couch/isCollectionProtected.js", function mockProtection() {
  return {
    isCollectionProtected: async function isNeverProtected() {
      return false
    },
  }
})

vi.mock("./collections.js", function mockFetchingStatus() {
  return {
    markCollectionAsFetching: function markAsFetching() {
      return of(null)
    },
  }
})

vi.mock("./saveOrUpdateCover.js", function mockCover() {
  return { saveOrUpdateCover: async function saveNoCover() {} }
})

vi.mock("./fetchMetadata.js", function mockFetchMetadata() {
  return { fetchMetadata: mocks.fetchMetadata }
})

import { processRefreshMetadata } from "./processRefreshMetadata.js"

const duneSeries = (collection: Partial<CollectionDocType> = {}) =>
  collectionNamed("dune", {
    linkType: "koofr",
    linkData: { mountId: "mount", filePath: "/Dune [oboku~series]" },
    metadata: [{ type: "link", title: "Dune [oboku~series]" }],
    ...collection,
  })

// The other steps are mocked, so the refresh reads the user database only
// through `fetch`.
const dbHoldingLibrarySyncs = (librarySyncIds: string[]) =>
  ({
    fetch: async function readByIds({ keys }: { keys: string[] }) {
      return {
        rows: keys.map((key) =>
          librarySyncIds.includes(key)
            ? { key, id: key, doc: { _id: key, rx_model: "datasource" } }
            : { key, error: "not_found" },
        ),
      }
    },
  }) as unknown as nano.DocumentScope<unknown>

const refresh = async ({
  collection,
  librarySyncIdsInDb,
}: {
  collection: CollectionDocType
  librarySyncIdsInDb: string[]
}) => {
  mocks.atomicUpdate.mockReset()
  mocks.fetchMetadata.mockReset()
  mocks.fetchMetadata.mockResolvedValue([])
  mocks.findOne.mockResolvedValue(collection)
  const getFolderMetadata = vi.fn(async function readFolder() {
    return { name: "Dune Saga [oboku~series]" }
  })

  await processRefreshMetadata(
    collection,
    {
      db: dbHoldingLibrarySyncs(librarySyncIdsInDb),
      providerCredentials: {},
      userNameHex: "reader",
    },
    // The cover step is mocked, so the refresh reads no cover.
    {} as unknown as CoversService,
    // The refresh reads its source only through getFolderMetadata.
    { getFolderMetadata } as unknown as PluginsService,
  )

  const toWrittenCollection = mocks.atomicUpdate.mock.lastCall?.[3]

  if (!toWrittenCollection) throw new Error("The refresh wrote no collection")

  const writtenCollection: CollectionDocType = toWrittenCollection(collection)

  return { getFolderMetadata, writtenCollection }
}

describe("processRefreshMetadata", () => {
  it("reads the folder name from the source of a collection that a library sync covers", async () => {
    const { getFolderMetadata, writtenCollection } = await refresh({
      collection: duneSeries({ librarySyncIds: ["library-sync"] }),
      librarySyncIdsInDb: ["library-sync"],
    })

    expect(getFolderMetadata).toHaveBeenCalledOnce()
    expect(writtenCollection.metadata).toContainEqual({
      type: "link",
      title: "Dune Saga [oboku~series]",
    })
  })

  it("uses the folder name of the last sync, and not the source, for a collection that lists no library sync", async () => {
    const { getFolderMetadata, writtenCollection } = await refresh({
      collection: duneSeries(),
      librarySyncIdsInDb: ["library-sync"],
    })

    expect(getFolderMetadata).not.toHaveBeenCalled()
    expect(mocks.fetchMetadata).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Dune" }),
      expect.anything(),
    )
    expect(writtenCollection.type).toBe("series")
    expect(writtenCollection.metadata).toContainEqual({
      type: "link",
      title: "Dune [oboku~series]",
    })
  })

  it("does not read the source of a collection whose library syncs were all removed", async () => {
    const { getFolderMetadata } = await refresh({
      collection: duneSeries({ librarySyncIds: ["removed-sync"] }),
      librarySyncIdsInDb: ["library-sync"],
    })

    expect(getFolderMetadata).not.toHaveBeenCalled()
  })
})
