import { firstValueFrom, Subject } from "rxjs"
import { describe, expect, it, vi } from "vitest"
import type { LinkDocType } from "@oboku/shared"
import type { CoversService } from "../../covers/covers.service.js"
import { findNoMovedLinks } from "../../integrations/plugins/helpers.js"
import type {
  SynchronizeAbleItem,
  SynchronizeAbleLibrarySync,
} from "../../integrations/plugins/types.js"
import { SyncReport } from "./SyncReport.js"
import { synchronizeFromLibrarySync } from "./synchronizeFromLibrarySync.js"
import type { Context } from "./types.js"

const { getOrCreateTagFromName, atomicUpdate } = vi.hoisted(
  function createDbHelperSpies() {
    return {
      getOrCreateTagFromName: vi.fn(async function createTag(
        _db: unknown,
        name: string,
      ) {
        return { id: `tag-${name}`, created: true }
      }),
      atomicUpdate: vi.fn(),
    }
  },
)

vi.mock(
  "../../couch/dbHelpers.js",
  async function mockDbHelpers(importOriginal) {
    return {
      ...(await importOriginal<typeof import("../../couch/dbHelpers.js")>()),
      getOrCreateTagFromName,
      atomicUpdate,
    }
  },
)

const syncOptions = { maxConcurrentItems: 10 }

const fileNamed = (name: string): SynchronizeAbleItem => ({
  type: "file",
  name,
  modifiedAt: "2026-11-01T10:00:00.000Z",
  linkData: { fileId: name },
})

const createEmptyUserDb = () => ({
  find: vi.fn(async function findNoDocument() {
    return { docs: [] }
  }),
})

const failLookup = () => {
  throw new Error("The lookup failed")
}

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
    const slowWrite = new Subject<never>()
    const toLinkIdentity = vi.fn(function identifyFile(
      item: SynchronizeAbleItem,
    ) {
      if (item.name === "failing.epub") throw lookupFailure

      return undefined
    })
    const insert = vi.fn(function writeSlowBook() {
      return firstValueFrom(slowWrite)
    })
    // One book fails at its lookup and the other waits at its first write, so
    // the sync reads nothing else from its context.
    const ctx = {
      plugin: { findMovedLinks: findNoMovedLinks, toLinkIdentity },
      syncReport: new SyncReport("library-sync", "reader@example.com"),
      db: { ...createEmptyUserDb(), insert },
      sourceType: "DRIVE",
      librarySync: {},
    } as unknown as Context
    // The sync fails before it reads a cover.
    const coversService = {} as unknown as CoversService
    const recordFailure = vi.fn<(error: unknown) => void>()

    const syncing = synchronizeFromLibrarySync(
      folderOfTwoBooks,
      ctx,
      coversService,
      syncOptions,
    ).catch(recordFailure)
    await vi.waitFor(function expectBothBooksStarted() {
      expect(toLinkIdentity).toHaveBeenCalledTimes(2)
      expect(insert).toHaveBeenCalledTimes(1)
    })
    await new Promise(setImmediate)

    expect(recordFailure).not.toHaveBeenCalled()

    slowWrite.error(new Error("The slow write failed"))
    await syncing

    expect(recordFailure).toHaveBeenCalledExactlyOnceWith(lookupFailure)
  })

  it("skips a file named with the ignore directive inside a folder", async () => {
    const toLinkIdentity = vi.fn(failLookup)
    // The book fails at the link lookup, so the sync reads nothing else from
    // its context.
    const ctx = {
      plugin: { findMovedLinks: findNoMovedLinks, toLinkIdentity },
      syncReport: new SyncReport("library-sync", "reader@example.com"),
      db: createEmptyUserDb(),
      sourceType: "DRIVE",
      librarySync: {},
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
      syncOptions,
    ).catch(function ignoreLookupFailure() {})

    expect(toLinkIdentity).toHaveBeenCalledExactlyOnceWith(
      fileNamed("kept.epub"),
      ctx,
    )
  })

  it("skips a file that the library sync stores the ignore directive for", async () => {
    const toLinkIdentity = vi.fn(failLookup)
    // The book fails at the link lookup, so the sync reads nothing else from
    // its context.
    const ctx = {
      plugin: { findMovedLinks: findNoMovedLinks, toLinkIdentity },
      syncReport: new SyncReport("library-sync", "reader@example.com"),
      db: createEmptyUserDb(),
      sourceType: "DRIVE",
      librarySync: {
        directives: [
          { target: { fileId: "draft.epub" }, directives: ["ignore"] },
        ],
      },
    } as unknown as Context
    // The sync fails before it reads a cover.
    const coversService = {} as unknown as CoversService

    await synchronizeFromLibrarySync(
      { items: [fileNamed("draft.epub"), fileNamed("kept.epub")] },
      ctx,
      coversService,
      syncOptions,
    ).catch(function ignoreLookupFailure() {})

    expect(toLinkIdentity).toHaveBeenCalledExactlyOnceWith(
      fileNamed("kept.epub"),
      ctx,
    )
  })

  it("creates no tag named by an ignored item or an item under it", async () => {
    getOrCreateTagFromName.mockClear()
    // The book fails at the link lookup and the tag creation is mocked, so the
    // sync reads nothing else from its context.
    const ctx = {
      plugin: { findMovedLinks: findNoMovedLinks, toLinkIdentity: failLookup },
      syncReport: new SyncReport("library-sync", "reader@example.com"),
      db: createEmptyUserDb(),
      sourceType: "DRIVE",
      librarySync: {},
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
      syncOptions,
    ).catch(function ignoreLookupFailure() {})

    expect(getOrCreateTagFromName.mock.calls.map(([, name]) => name)).toEqual([
      "classics",
    ])
  })

  it("points each moved book file at its new file before it reads the book files, and leaves the metadata refresh to the sync of its book", async () => {
    const movedLink: LinkDocType = {
      _id: "link-dune",
      _rev: "1-a",
      rxdbMeta: { lwt: 0 },
      rx_model: "link",
      type: "DRIVE",
      data: { fileId: "dune-before-the-move" },
      book: "book-dune",
      modifiedAt: null,
      createdAt: "2026-10-01T10:00:00.000Z",
    }
    const movedFile = fileNamed("dune.epub")
    const ignoredFile = fileNamed("draft [oboku~ignore].epub")
    const fileInIgnoredFolder = fileNamed("lost.epub")
    const findMovedLinks = vi.fn(async function findMovedDune() {
      return [{ link: movedLink, linkData: movedFile.linkData }]
    })
    const refreshBookMetadata = vi.fn(async function queueRefresh() {})
    atomicUpdate.mockImplementation(async function updateLink(
      _db: unknown,
      _model: string,
      _id: string,
      update: (link: LinkDocType) => LinkDocType,
    ) {
      return update(movedLink)
    })
    const db = createEmptyUserDb()
    // The book fails at the link lookup, so the sync reads nothing else from
    // its context.
    const ctx = {
      plugin: { findMovedLinks, toLinkIdentity: failLookup },
      syncReport: new SyncReport("library-sync", "reader@example.com"),
      db,
      refreshBookMetadata,
      sourceType: "DRIVE",
      librarySync: {},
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
              movedFile,
              ignoredFile,
              {
                type: "folder",
                name: "Old [oboku~ignore]",
                modifiedAt: "2026-11-01T10:00:00.000Z",
                linkData: { fileId: "old" },
                items: [fileInIgnoredFolder],
              },
            ],
          },
        ],
      },
      ctx,
      coversService,
      syncOptions,
    ).catch(function ignoreLookupFailure() {})

    expect(findMovedLinks).toHaveBeenCalledExactlyOnceWith(
      {
        files: [movedFile, ignoredFile, fileInIgnoredFolder],
        bookFiles: [movedFile],
      },
      ctx,
    )
    expect(atomicUpdate).toHaveBeenCalledExactlyOnceWith(
      ctx.db,
      "link",
      movedLink._id,
      expect.any(Function),
    )
    await expect(atomicUpdate.mock.results[0]?.value).resolves.toEqual({
      ...movedLink,
      data: movedFile.linkData,
    })
    expect(refreshBookMetadata).not.toHaveBeenCalled()
    expect(atomicUpdate.mock.invocationCallOrder[0]).toBeLessThan(
      db.find.mock.invocationCallOrder[0] ?? 0,
    )
  })
})
