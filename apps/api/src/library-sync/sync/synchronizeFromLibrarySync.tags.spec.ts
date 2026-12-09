import type { TagsDocType } from "@oboku/shared"
import { beforeEach, describe, expect, it, vi } from "vitest"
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

const createUserDb = (tags: TagsDocType[]) => ({
  find: async function findTagsByName({
    selector,
  }: {
    selector: { rx_model?: string; name?: unknown }
  }) {
    const docs = tags.filter(function isSelectedTag(tag) {
      return selector.rx_model === "tag" && tag.name === selector.name
    })

    return { docs, bookmark: "last-page" }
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

const synchronizeAndReport = async (item: SynchronizeAbleItem) => {
  const syncReport = new SyncReport("library-sync", "reader@example.com")

  await synchronizeFromLibrarySync(
    { items: [item] },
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

  return syncReport.prepare().report
}

describe("synchronizeFromLibrarySync tags", () => {
  beforeEach(function tagEachSyncedBookClassic() {
    mocks.createOrUpdateBook.mockImplementation(async function tagBookClassic({
      ctx,
    }: Parameters<typeof createOrUpdateBook>[0]) {
      ctx.syncReport.addOrUpdateTagsToBook({
        book: { _id: "book-dune" },
        tags: [{ _id: classic._id }],
      })
    })
  })

  it("names the tags that a book gets from its library sync in the report", async () => {
    const report = await synchronizeAndReport({
      type: "file",
      name: "Dune.epub",
      modifiedAt: "2026-11-01T10:00:00.000Z",
      linkData: { fileId: "dune" },
      tags: [classic._id],
    })

    expect(report).toContainEqual(
      expect.objectContaining({
        id: "book-dune",
        linkedTo: [{ id: classic._id, label: "classic", rx_model: "tag" }],
      }),
    )
  })

  it("names a tag that exists already and that a book gets from a directive in its name", async () => {
    const report = await synchronizeAndReport({
      type: "file",
      name: "Dune [oboku~tags~classic].epub",
      modifiedAt: "2026-11-01T10:00:00.000Z",
      linkData: { fileId: "dune" },
    })

    expect(report).toContainEqual(
      expect.objectContaining({
        id: "book-dune",
        linkedTo: [{ id: classic._id, label: "classic", rx_model: "tag" }],
      }),
    )
  })

  it("names a tag that a book gets from a directive that its library sync stores", async () => {
    const report = await synchronizeAndReport({
      type: "file",
      name: "Dune.epub",
      modifiedAt: "2026-11-01T10:00:00.000Z",
      linkData: { fileId: "dune" },
      directives: ["tags~classic"],
    })

    expect(report).toContainEqual(
      expect.objectContaining({
        id: "book-dune",
        linkedTo: [{ id: classic._id, label: "classic", rx_model: "tag" }],
      }),
    )
  })
})
