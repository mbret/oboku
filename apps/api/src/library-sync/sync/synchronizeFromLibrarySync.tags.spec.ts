import type { TagsDocType } from "@oboku/shared"
import { describe, expect, it, vi } from "vitest"
import type { CoversService } from "../../covers/covers.service.js"
import { findNoMovedLinks } from "../../plugins/helpers.js"
import type { SynchronizeAbleItem } from "../../plugins/types.js"
import type { createOrUpdateBook } from "./books/createOrUpdateBook.js"
import { SyncReport } from "./SyncReport.js"
import type { Context } from "./types.js"

const mocks = vi.hoisted(function createSyncMocks() {
  return { createOrUpdateBook: vi.fn() }
})

vi.mock("./books/createOrUpdateBook.js", function mockCreateOrUpdateBook() {
  return { createOrUpdateBook: mocks.createOrUpdateBook }
})

import { synchronizeFromLibrarySync } from "./synchronizeFromLibrarySync.js"

const classic: TagsDocType = {
  _id: "tag-classic",
  _rev: "1-a",
  rxdbMeta: { lwt: 0 },
  rx_model: "tag",
  name: "classic",
  isProtected: false,
  books: [],
  modifiedAt: null,
  createdAt: "2026-11-01T10:00:00.000Z",
}

const dune: SynchronizeAbleItem = {
  type: "file",
  name: "Dune.epub",
  modifiedAt: "2026-11-01T10:00:00.000Z",
  linkData: { fileId: "dune" },
  tags: [classic._id],
}

const createUserDb = (tags: TagsDocType[]) => ({
  find: async function findNoDocument() {
    return { docs: [], bookmark: "last-page" }
  },
  fetch: async function readTagsById({ keys }: { keys: string[] }) {
    return {
      offset: 0,
      total_rows: keys.length,
      rows: tags
        .filter((tag) => keys.includes(tag._id))
        .map(function toFetchedRow(tag) {
          return {
            id: tag._id,
            key: tag._id,
            value: { rev: tag._rev },
            doc: tag,
          }
        }),
    }
  },
})

describe("synchronizeFromLibrarySync tags", () => {
  it("names the tags that a book gets from its library sync in the report", async () => {
    mocks.createOrUpdateBook.mockImplementation(async function tagBook({
      ctx,
      item,
    }: Parameters<typeof createOrUpdateBook>[0]) {
      ctx.syncReport.addOrUpdateTagsToBook({
        book: { _id: "book-dune" },
        tags: (item.tags ?? []).map((_id) => ({ _id })),
      })
    })
    const syncReport = new SyncReport("library-sync", "reader@example.com")

    await synchronizeFromLibrarySync(
      { items: [dune] },
      // The book step is mocked, so the sync reads no cover and nothing else
      // from its context.
      {
        dataSourceId: "library-sync",
        db: createUserDb([classic]),
        plugin: { findMovedLinks: findNoMovedLinks },
        syncReport,
      } as unknown as Context,
      {} as unknown as CoversService,
      { maxConcurrentItems: 10 },
    )

    expect(syncReport.prepare().report).toContainEqual(
      expect.objectContaining({
        id: "book-dune",
        linkedTo: [{ id: classic._id, label: "classic", rx_model: "tag" }],
      }),
    )
  })
})
