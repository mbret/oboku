import { firstValueFrom, Subject } from "rxjs"
import { describe, expect, it, vi } from "vitest"
import type { CoversService } from "../../covers/covers.service.js"
import type {
  SynchronizeAbleItem,
  SynchronizeAbleLibrarySync,
} from "../../plugins/types.js"
import { SyncReport } from "./SyncReport.js"
import { synchronizeFromLibrarySync } from "./synchronizeFromLibrarySync.js"
import type { Context } from "./types.js"

const { getOrCreateTagFromName } = vi.hoisted(
  function createGetOrCreateTagSpy() {
    return {
      getOrCreateTagFromName: vi.fn(async function createTag(
        _db: unknown,
        name: string,
      ) {
        return { id: `tag-${name}`, created: true }
      }),
    }
  },
)

vi.mock(
  "../../couch/dbHelpers.js",
  async function mockDbHelpers(importOriginal) {
    return {
      ...(await importOriginal<typeof import("../../couch/dbHelpers.js")>()),
      getOrCreateTagFromName,
    }
  },
)

const fileNamed = (name: string): SynchronizeAbleItem => ({
  type: "file",
  name,
  modifiedAt: "2026-11-01T10:00:00.000Z",
  linkData: { fileId: name },
})

const folderOfTwoBooks: SynchronizeAbleLibrarySync = {
  items: [
    {
      type: "folder",
      name: "Fantasy [oboku~no_collection]",
      modifiedAt: "2026-11-01T10:00:00.000Z",
      linkData: { fileId: "fantasy" },
      items: [fileNamed("failing.epub"), fileNamed("slow.epub")],
    },
  ],
}

describe("synchronizeFromLibrarySync", () => {
  it("waits for every item to finish before it fails", async () => {
    const lookupFailure = new Error("The lookup failed")
    const slowLookup = new Subject<never>()
    const getLinkCandidatesForItem = vi.fn(function lookUpLinks(
      item: SynchronizeAbleItem,
    ) {
      return item.name === "slow.epub"
        ? firstValueFrom(slowLookup)
        : Promise.reject(lookupFailure)
    })
    // Both books fail at the link lookup, so the sync reads nothing else from
    // its context.
    const ctx = {
      plugin: { getLinkCandidatesForItem },
      syncReport: new SyncReport("library-sync", "reader@example.com"),
    } as unknown as Context
    // The sync fails before it reads a cover.
    const coversService = {} as unknown as CoversService
    const recordFailure = vi.fn<(error: unknown) => void>()

    const syncing = synchronizeFromLibrarySync(
      folderOfTwoBooks,
      ctx,
      coversService,
    ).catch(recordFailure)
    await vi.waitFor(function expectBothLookupsStarted() {
      expect(getLinkCandidatesForItem).toHaveBeenCalledTimes(2)
    })
    await new Promise(setImmediate)

    expect(recordFailure).not.toHaveBeenCalled()

    slowLookup.error(new Error("The slow lookup failed"))
    await syncing

    expect(recordFailure).toHaveBeenCalledExactlyOnceWith(lookupFailure)
  })

  it("skips a file named with the ignore directive inside a folder", async () => {
    const getLinkCandidatesForItem = vi.fn(function failLookup() {
      return Promise.reject(new Error("The lookup failed"))
    })
    // The book fails at the link lookup, so the sync reads nothing else from
    // its context.
    const ctx = {
      plugin: { getLinkCandidatesForItem },
      syncReport: new SyncReport("library-sync", "reader@example.com"),
    } as unknown as Context
    // The sync fails before it reads a cover.
    const coversService = {} as unknown as CoversService

    await synchronizeFromLibrarySync(
      {
        items: [
          {
            type: "folder",
            name: "Fantasy [oboku~no_collection]",
            modifiedAt: "2026-11-01T10:00:00.000Z",
            linkData: { fileId: "fantasy" },
            items: [
              fileNamed("draft [oboku~ignore].epub"),
              fileNamed("kept.epub"),
            ],
          },
        ],
      },
      ctx,
      coversService,
    ).catch(function ignoreLookupFailure() {})

    expect(getLinkCandidatesForItem).toHaveBeenCalledExactlyOnceWith(
      fileNamed("kept.epub"),
      ctx,
    )
  })

  it("creates no tag named by an ignored item or an item under it", async () => {
    getOrCreateTagFromName.mockClear()
    // The book fails at the link lookup and the tag creation is mocked, so the
    // sync reads nothing else from its context.
    const ctx = {
      plugin: {
        getLinkCandidatesForItem: function failLookup() {
          return Promise.reject(new Error("The lookup failed"))
        },
      },
      syncReport: new SyncReport("library-sync", "reader@example.com"),
    } as unknown as Context
    // The sync fails before it reads a cover.
    const coversService = {} as unknown as CoversService

    await synchronizeFromLibrarySync(
      {
        items: [
          {
            type: "folder",
            name: "Fantasy [oboku~no_collection]",
            modifiedAt: "2026-11-01T10:00:00.000Z",
            linkData: { fileId: "fantasy" },
            items: [
              fileNamed("draft [oboku~ignore] [oboku~tags~drafts].epub"),
              {
                type: "folder",
                name: "Old [oboku~ignore] [oboku~tags~old]",
                modifiedAt: "2026-11-01T10:00:00.000Z",
                linkData: { fileId: "old" },
                items: [fileNamed("lost [oboku~tags~lost].epub")],
              },
              fileNamed("kept [oboku~tags~classics].epub"),
            ],
          },
        ],
      },
      ctx,
      coversService,
    ).catch(function ignoreLookupFailure() {})

    expect(getOrCreateTagFromName.mock.calls.map(([, name]) => name)).toEqual([
      "classics",
    ])
  })
})
