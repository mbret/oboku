import { createBookDefaults } from "@oboku/shared"
import { of } from "rxjs"
import { describe, expect, it, vi } from "vitest"
import type { CoversService } from "../../../covers/covers.service.js"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import {
  type LinkCandidate,
  readCandidates,
  type SyncCandidates,
} from "../candidates.js"
import { SyncReport } from "../SyncReport.js"
import type { Context } from "../types.js"

const mocks = vi.hoisted(function createBookSyncMocks() {
  return {
    fetchByIds: vi.fn(),
    atomicUpdate: vi.fn(),
    addTagsToBookIfNotExist: vi.fn(),
    createBook: vi.fn(),
    insert: vi.fn(),
    addLinkToBookIfNotExist: vi.fn(),
    updateTagsForBook: vi.fn(),
    synchronizeBookWithParentCollections: vi.fn(),
  }
})

vi.mock(
  "../../../couch/dbHelpers.js",
  async function mockDbHelpers(importOriginal) {
    return {
      ...(await importOriginal<typeof import("../../../couch/dbHelpers.js")>()),
      fetchByIds: mocks.fetchByIds,
      atomicUpdate: mocks.atomicUpdate,
      addTagsToBookIfNotExist: mocks.addTagsToBookIfNotExist,
      createBook: mocks.createBook,
      insert: mocks.insert,
      addLinkToBookIfNotExist: mocks.addLinkToBookIfNotExist,
    }
  },
)

vi.mock(
  "./updateTagsForBook.js",
  async function mockUpdateTagsForBook(importOriginal) {
    return {
      ...(await importOriginal<typeof import("./updateTagsForBook.js")>()),
      updateTagsForBook: mocks.updateTagsForBook,
    }
  },
)

vi.mock(
  "./synchronizeBookWithParentCollections.js",
  function mockSynchronizeBookWithParentCollections() {
    return {
      synchronizeBookWithParentCollections:
        mocks.synchronizeBookWithParentCollections,
    }
  },
)

vi.mock(
  "./findLiveLinksOfLiveBooks.js",
  function mockFindLiveLinksOfLiveBooks() {
    return {
      findLiveLinksOfLiveBooks: async function keepEveryLink(
        _db: unknown,
        links: LinkCandidate[],
      ) {
        return links
      },
    }
  },
)

vi.mock("../linkData.js", function mockLinkData() {
  return { updateLinkData: vi.fn() }
})

import { createOrUpdateBook } from "./createOrUpdateBook.js"

const bookId = "book-dune"
const modifiedAt = "2026-11-01T10:00:00.000Z"
const metadataUpdatedAfterTheFileChanged = Date.parse(
  "2026-11-02T10:00:00.000Z",
)

const linkOfDune: LinkCandidate = {
  _id: "link-dune",
  type: "DRIVE",
  data: { fileId: "dune.epub" },
  book: bookId,
  isUsingSameSourceCredentials: true,
}

const dune: SynchronizeAbleItem = {
  type: "file",
  name: "dune.epub",
  modifiedAt,
  linkData: { fileId: "dune.epub" },
}

const privateFolder: SynchronizeAbleItem = {
  type: "folder",
  name: "Private [oboku~tags~secret]",
  modifiedAt,
  linkData: { fileId: "private" },
  items: [dune],
}

const candidatesOf = (links: LinkCandidate[]): SyncCandidates => ({
  findLinks: function findLinksOfDune() {
    return links
  },
  findCollections: function findNoCollection() {
    return []
  },
  setLink: vi.fn(),
  setCollection: vi.fn(),
})

const syncDune = async ({
  candidates,
  item = dune,
  movedLinkIds = new Set(),
}: {
  candidates: SyncCandidates
  item?: SynchronizeAbleItem
  movedLinkIds?: ReadonlySet<string>
}) => {
  mocks.addTagsToBookIfNotExist.mockReset().mockResolvedValue({
    appliedTagIds: [],
    bookUpdated: null,
  })
  mocks.updateTagsForBook.mockReset()
  mocks.synchronizeBookWithParentCollections.mockReset()

  const refreshBookMetadata = vi.fn(async function queueRefresh() {})
  // createOrUpdateBook reads only these members of its context. The helpers
  // that it passes the context to are mocked.
  const ctx = {
    plugin: {
      toLinkIdentity: function toIdentityOfDune() {
        return {
          type: "DRIVE",
          data: { fileId: "dune.epub" },
          isUsingSameSourceCredentials: true,
        }
      },
    },
    syncReport: new SyncReport("library-sync", "reader@example.com"),
    db: {},
    userNameHex: "726561646572",
    sourceType: "DRIVE",
    librarySync: {},
    refreshBookMetadata,
  } as unknown as Context
  // createOrUpdateBook calls only `isCoverExist` on the covers service.
  const coversService = {
    isCoverExist: function findCover() {
      return of(true)
    },
  } as unknown as CoversService

  await createOrUpdateBook({
    ctx,
    item,
    parents: [privateFolder],
    collectionParents: [],
    coversService,
    movedLinkIds,
    bookLists: { add: vi.fn() },
    candidates,
  })

  return { ctx, refreshBookMetadata }
}

const storeDune = () => {
  mocks.fetchByIds.mockReset().mockResolvedValue([
    {
      _id: bookId,
      isAttachedToDataSource: true,
      lastMetadataUpdatedAt: metadataUpdatedAfterTheFileChanged,
      tags: [],
      collections: [],
    },
  ])
}

describe("createOrUpdateBook", () => {
  it("refreshes the metadata of a book whose file moved, once the tags of its new folders are stored", async () => {
    storeDune()

    const { ctx, refreshBookMetadata } = await syncDune({
      candidates: candidatesOf([linkOfDune]),
      item: { ...dune, tags: ["tag-protected"] },
      movedLinkIds: new Set([linkOfDune._id]),
    })

    expect(mocks.updateTagsForBook).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ _id: bookId }),
      ["secret"],
      expect.anything(),
    )
    expect(mocks.addTagsToBookIfNotExist).toHaveBeenCalledExactlyOnceWith(
      ctx.db,
      bookId,
      ["tag-protected"],
    )
    expect(refreshBookMetadata).toHaveBeenCalledExactlyOnceWith({ bookId })
    expect(mocks.updateTagsForBook.mock.invocationCallOrder[0]).toBeLessThan(
      refreshBookMetadata.mock.invocationCallOrder[0] ?? 0,
    )
    expect(
      mocks.addTagsToBookIfNotExist.mock.invocationCallOrder[0],
    ).toBeLessThan(refreshBookMetadata.mock.invocationCallOrder[0] ?? 0)
  })

  it("leaves the metadata of an up to date book when only another of its files moved", async () => {
    storeDune()

    const { refreshBookMetadata } = await syncDune({
      candidates: candidatesOf([linkOfDune]),
      movedLinkIds: new Set(["link-dune-copy"]),
    })

    expect(refreshBookMetadata).not.toHaveBeenCalled()
  })

  it("stores the tags of its library sync on a new book before it refreshes its metadata", async () => {
    const newBookId = "book-new"
    mocks.createBook
      .mockReset()
      .mockResolvedValue({ id: newBookId, book: createBookDefaults() })
    mocks.insert.mockReset().mockResolvedValue({ id: "link-new" })
    mocks.addLinkToBookIfNotExist.mockReset().mockResolvedValue(null)

    const { ctx, refreshBookMetadata } = await syncDune({
      candidates: candidatesOf([]),
      item: { ...dune, tags: ["tag-protected"] },
    })

    expect(mocks.addTagsToBookIfNotExist).toHaveBeenCalledExactlyOnceWith(
      ctx.db,
      newBookId,
      ["tag-protected"],
    )
    expect(refreshBookMetadata).toHaveBeenCalledExactlyOnceWith({
      bookId: newBookId,
    })
    expect(
      mocks.addTagsToBookIfNotExist.mock.invocationCallOrder[0],
    ).toBeLessThan(refreshBookMetadata.mock.invocationCallOrder[0] ?? 0)
  })

  it("gives a book file whose book is missing to the book it creates", async () => {
    const newBookId = "book-new"
    mocks.fetchByIds.mockReset().mockResolvedValue([])
    mocks.createBook
      .mockReset()
      .mockResolvedValue({ id: newBookId, book: createBookDefaults() })
    mocks.atomicUpdate.mockReset()
    mocks.insert.mockReset()
    mocks.addLinkToBookIfNotExist.mockReset().mockResolvedValue(null)
    const candidates = candidatesOf([linkOfDune])

    const { ctx } = await syncDune({ candidates })
    const updateStoredLink = mocks.atomicUpdate.mock.calls[0]?.[3]

    expect(mocks.atomicUpdate).toHaveBeenCalledExactlyOnceWith(
      ctx.db,
      "link",
      linkOfDune._id,
      expect.any(Function),
    )
    expect(updateStoredLink?.({ _id: linkOfDune._id, book: bookId })).toEqual({
      _id: linkOfDune._id,
      book: newBookId,
    })
    expect(mocks.insert).not.toHaveBeenCalled()
    expect(candidates.setLink).toHaveBeenCalledExactlyOnceWith({
      _id: linkOfDune._id,
      type: "DRIVE",
      data: { fileId: "dune.epub" },
      book: newBookId,
    })
    expect(mocks.addLinkToBookIfNotExist).toHaveBeenCalledExactlyOnceWith(
      ctx.db,
      newBookId,
      linkOfDune._id,
    )
  })

  it("finds the book file that an earlier item of the run created, so a file listed twice makes one book", async () => {
    const newBookId = "book-new"
    mocks.createBook
      .mockReset()
      .mockResolvedValue({ id: newBookId, book: createBookDefaults() })
    mocks.insert.mockReset().mockResolvedValue({ id: "link-new" })
    mocks.addLinkToBookIfNotExist.mockReset().mockResolvedValue(null)
    mocks.fetchByIds.mockReset().mockResolvedValue([
      {
        _id: newBookId,
        isAttachedToDataSource: true,
        lastMetadataUpdatedAt: metadataUpdatedAfterTheFileChanged,
        tags: [],
        collections: [],
      },
    ])
    const candidates = await readCandidates({
      db: {
        find: async function findNoDocument() {
          return { docs: [] }
        },
      },
      sourceType: "DRIVE",
    })

    await syncDune({ candidates })
    const { ctx } = await syncDune({ candidates })

    expect(mocks.createBook).toHaveBeenCalledTimes(1)
    expect(mocks.fetchByIds).toHaveBeenCalledExactlyOnceWith(ctx.db, "book", [
      newBookId,
    ])
  })
})
