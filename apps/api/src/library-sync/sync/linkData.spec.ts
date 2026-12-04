import type { CollectionDocType, LinkDocTypeForSource } from "@oboku/shared"
import type createNano from "nano"
import { SyncReport } from "./SyncReport.js"
import { updateCollectionLinkData, updateLinkData } from "./linkData.js"

const storedLink: LinkDocTypeForSource<"webdav"> = {
  _id: "link-1",
  _rev: "1",
  rxdbMeta: { lwt: 0 },
  rx_model: "link",
  type: "webdav",
  book: "book-1",
  data: { connectorId: "connector", filePath: "/books/1.epub", etag: "v1" },
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: null,
}

const storedOpdsLink: LinkDocTypeForSource<"opds"> = {
  _id: "link-2",
  _rev: "1",
  rxdbMeta: { lwt: 0 },
  rx_model: "link",
  type: "opds",
  book: "book-2",
  data: {
    connectorId: "connector",
    entryId: "urn:book:2",
    title: "Book 2",
    acquisition: {
      href: "https://catalog.example.com/2.epub",
      type: "application/epub+zip",
    },
  },
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: null,
}

const storedCollection: CollectionDocType<"webdav"> = {
  _id: "collection-1",
  _rev: "1",
  rxdbMeta: { lwt: 0 },
  rx_model: "obokucollection",
  books: [],
  linkType: "webdav",
  linkData: { connectorId: "connector", filePath: "/books", etag: "v1" },
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: null,
}

function createSyncContext(storedDoc: object) {
  const insert = vi.fn<(doc: object) => Promise<{ ok: boolean }>>(
    async function acknowledgeInsert() {
      return { ok: true }
    },
  )
  const syncReport = new SyncReport("data-source", "user")

  return {
    // atomicUpdate only reads and writes the stored document, so the fake
    // leaves out the rest of nano's DocumentScope.
    db: {
      get: async function readStoredDoc() {
        return structuredClone(storedDoc)
      },
      insert,
    } as unknown as createNano.DocumentScope<unknown>,
    insert,
    syncReport,
  }
}

describe("updateLinkData", () => {
  it("writes nothing when the sync reports what the link holds, in any order", async () => {
    const ctx = createSyncContext(storedLink)
    const updateLink = vi.spyOn(ctx.syncReport, "updateLink")

    await updateLinkData(ctx, storedLink, {
      etag: "v1",
      filePath: "/books/1.epub",
      connectorId: "connector",
    })

    expect(ctx.insert).not.toHaveBeenCalled()
    expect(updateLink).not.toHaveBeenCalled()
  })

  it("writes nothing when an earlier item of the run already stored what the sync reports", async () => {
    const linkSyncedByEarlierItem: LinkDocTypeForSource<"webdav"> = {
      ...storedLink,
      data: { ...storedLink.data, etag: "v2" },
    }
    const ctx = createSyncContext(linkSyncedByEarlierItem)
    const updateLink = vi.spyOn(ctx.syncReport, "updateLink")

    await updateLinkData(ctx, storedLink, {
      filePath: "/books/1.epub",
      etag: "v2",
    })

    expect(ctx.insert).not.toHaveBeenCalled()
    expect(updateLink).not.toHaveBeenCalled()
  })

  it("writes nothing when the sync reports part of what the link holds", async () => {
    const ctx = createSyncContext(storedLink)

    await updateLinkData(ctx, storedLink, {
      connectorId: "connector",
      filePath: "/books/1.epub",
    })

    expect(ctx.insert).not.toHaveBeenCalled()
  })

  it("merges what the sync reports into the link's data, and reports the link", async () => {
    const ctx = createSyncContext(storedLink)
    const updateLink = vi.spyOn(ctx.syncReport, "updateLink")

    await updateLinkData(ctx, storedLink, {
      filePath: "/books/1.epub",
      etag: "v2",
    })

    expect(ctx.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: "link-1",
        book: "book-1",
        data: {
          connectorId: "connector",
          filePath: "/books/1.epub",
          etag: "v2",
        },
      }),
    )
    expect(updateLink).toHaveBeenCalledWith("link-1")
  })

  it("removes a field that the sync reports as absent, and reports the link", async () => {
    const ctx = createSyncContext(storedLink)
    const updateLink = vi.spyOn(ctx.syncReport, "updateLink")

    await updateLinkData(ctx, storedLink, {
      filePath: "/books/1.epub",
      etag: undefined,
    })
    const [writtenLink] = ctx.insert.mock.calls[0] ?? []

    expect(writtenLink).toMatchObject({
      _id: "link-1",
      data: { connectorId: "connector", filePath: "/books/1.epub" },
    })
    expect(
      writtenLink && "data" in writtenLink ? writtenLink.data : undefined,
    ).not.toHaveProperty("etag")
    expect(updateLink).toHaveBeenCalledWith("link-1")
  })

  it("writes nothing when the sync reports as absent a field the link does not hold", async () => {
    const linkWithoutEtag: LinkDocTypeForSource<"webdav"> = {
      ...storedLink,
      data: { connectorId: "connector", filePath: "/books/1.epub" },
    }
    const ctx = createSyncContext(linkWithoutEtag)

    await updateLinkData(ctx, linkWithoutEtag, {
      filePath: "/books/1.epub",
      etag: undefined,
    })

    expect(ctx.insert).not.toHaveBeenCalled()
  })

  it("writes nothing when an OPDS entry reports the same acquisition", async () => {
    const ctx = createSyncContext(storedOpdsLink)

    await updateLinkData(ctx, storedOpdsLink, {
      ...storedOpdsLink.data,
      acquisition: {
        type: "application/epub+zip",
        href: "https://catalog.example.com/2.epub",
      },
    })

    expect(ctx.insert).not.toHaveBeenCalled()
  })

  it("stores the new acquisition an OPDS entry reports", async () => {
    const ctx = createSyncContext(storedOpdsLink)
    const movedAcquisition = {
      href: "https://cdn.example.com/2.epub",
      type: "application/epub+zip",
    }

    await updateLinkData(ctx, storedOpdsLink, {
      ...storedOpdsLink.data,
      acquisition: movedAcquisition,
    })

    expect(ctx.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: "link-2",
        data: { ...storedOpdsLink.data, acquisition: movedAcquisition },
      }),
    )
  })
})

describe("updateCollectionLinkData", () => {
  it("writes nothing when the sync reports what the collection holds", async () => {
    const ctx = createSyncContext(storedCollection)

    await updateCollectionLinkData(ctx, storedCollection, {
      connectorId: "connector",
      filePath: "/books",
    })

    expect(ctx.insert).not.toHaveBeenCalled()
  })

  it("merges what the sync reports into the collection's link data, and reports the collection", async () => {
    const ctx = createSyncContext(storedCollection)
    const updateCollection = vi.spyOn(ctx.syncReport, "updateCollection")

    await updateCollectionLinkData(ctx, storedCollection, {
      filePath: "/books",
      etag: "v2",
    })

    expect(ctx.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: "collection-1",
        books: [],
        linkData: { connectorId: "connector", filePath: "/books", etag: "v2" },
      }),
    )
    expect(updateCollection).toHaveBeenCalledWith("collection-1")
  })
})
