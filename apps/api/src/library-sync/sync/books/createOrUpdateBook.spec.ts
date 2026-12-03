import { of } from "rxjs"
import { describe, expect, it, vi } from "vitest"
import type { CoversService } from "../../../covers/covers.service.js"
import type {
  LinkCandidate,
  SynchronizeAbleItem,
} from "../../../plugins/types.js"
import { SyncReport } from "../SyncReport.js"
import type { Context } from "../types.js"

const mocks = vi.hoisted(function createBookSyncMocks() {
  return {
    findOne: vi.fn(),
    addTagsToBookIfNotExist: vi.fn(),
    updateTagsForBook: vi.fn(),
    synchronizeBookWithParentCollections: vi.fn(),
  }
})

vi.mock(
  "../../../couch/dbHelpers.js",
  async function mockDbHelpers(importOriginal) {
    return {
      ...(await importOriginal<typeof import("../../../couch/dbHelpers.js")>()),
      findOne: mocks.findOne,
      addTagsToBookIfNotExist: mocks.addTagsToBookIfNotExist,
    }
  },
)

vi.mock("./updateTagsForBook.js", function mockUpdateTagsForBook() {
  return { updateTagsForBook: mocks.updateTagsForBook }
})

vi.mock(
  "./synchronizeBookWithParentCollections.js",
  function mockSynchronizeBookWithParentCollections() {
    return {
      synchronizeBookWithParentCollections:
        mocks.synchronizeBookWithParentCollections,
    }
  },
)

vi.mock("./findLinksOfLiveBooks.js", function mockFindLinksOfLiveBooks() {
  return {
    findLinksOfLiveBooks: async function keepEveryLink(
      _db: unknown,
      links: LinkCandidate[],
    ) {
      return links
    },
  }
})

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
  _rev: "1-a",
  rxdbMeta: { lwt: 0 },
  rx_model: "link",
  type: "DRIVE",
  data: { fileId: "dune.epub" },
  book: bookId,
  modifiedAt: null,
  createdAt: "2026-10-01T10:00:00.000Z",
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

const syncDune = async ({
  movedBookIds,
}: {
  movedBookIds: ReadonlySet<string>
}) => {
  mocks.findOne.mockReset().mockResolvedValue({
    _id: bookId,
    isAttachedToDataSource: true,
    lastMetadataUpdatedAt: metadataUpdatedAfterTheFileChanged,
    tags: [],
  })
  mocks.addTagsToBookIfNotExist.mockReset().mockResolvedValue({
    appliedTagIds: [],
    bookUpdated: null,
    tagsUpdated: [],
  })
  mocks.updateTagsForBook.mockReset()
  mocks.synchronizeBookWithParentCollections.mockReset()

  const refreshBookMetadata = vi.fn(async function queueRefresh() {})
  // The book has a link and a stored book, so the sync reads nothing else
  // from its context.
  const ctx = {
    plugin: {
      getLinkCandidatesForItem: async function findLinkOfDune() {
        return { links: [linkOfDune] }
      },
    },
    syncReport: new SyncReport("library-sync", "reader@example.com"),
    db: {},
    userNameHex: "726561646572",
    refreshBookMetadata,
  } as unknown as Context
  // The book has a cover, so the sync reads nothing else from the service.
  const coversService = {
    isCoverExist: function findCover() {
      return of(true)
    },
  } as unknown as CoversService

  await createOrUpdateBook({
    ctx,
    item: dune,
    parents: [privateFolder],
    collectionParents: [],
    coversService,
    movedBookIds,
  })

  return { refreshBookMetadata }
}

describe("createOrUpdateBook", () => {
  it("refreshes the metadata of a book whose file moved, once the tags of its new folders are stored", async () => {
    const { refreshBookMetadata } = await syncDune({
      movedBookIds: new Set([bookId]),
    })

    expect(mocks.updateTagsForBook).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ _id: bookId }),
      ["secret"],
      expect.anything(),
    )
    expect(refreshBookMetadata).toHaveBeenCalledExactlyOnceWith({ bookId })
    expect(mocks.updateTagsForBook.mock.invocationCallOrder[0]).toBeLessThan(
      refreshBookMetadata.mock.invocationCallOrder[0] ?? 0,
    )
    expect(
      mocks.addTagsToBookIfNotExist.mock.invocationCallOrder[0],
    ).toBeLessThan(refreshBookMetadata.mock.invocationCallOrder[0] ?? 0)
  })

  it("leaves the metadata of an up to date book whose file did not move", async () => {
    const { refreshBookMetadata } = await syncDune({
      movedBookIds: new Set(),
    })

    expect(refreshBookMetadata).not.toHaveBeenCalled()
  })
})
