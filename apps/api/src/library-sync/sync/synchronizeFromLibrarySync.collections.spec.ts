import type { CollectionDocType, LinkDocTypeForSource } from "@oboku/shared"
import { filter, firstValueFrom, Subject } from "rxjs"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { CoversService } from "../../covers/covers.service.js"
import { findNoMovedLinks } from "../../plugins/helpers.js"
import type { SourcePlugin, SynchronizeAbleItem } from "../../plugins/types.js"
import {
  collectionNamed,
  createCollectionsDb,
} from "./collections/collectionsDb.fixture.js"
import type { createOrUpdateBook } from "./books/createOrUpdateBook.js"
import type { SyncedCollection } from "./collections/syncCollection.js"
import { SyncReport } from "./SyncReport.js"
import type { Context } from "./types.js"

const mocks = vi.hoisted(function createSyncMocks() {
  return { createOrUpdateBook: vi.fn(), syncCollection: vi.fn() }
})

vi.mock("./books/createOrUpdateBook.js", function mockCreateOrUpdateBook() {
  return { createOrUpdateBook: mocks.createOrUpdateBook }
})

vi.mock("./collections/syncCollection.js", function mockSyncCollection() {
  return { syncCollection: mocks.syncCollection }
})

import { synchronizeFromLibrarySync } from "./synchronizeFromLibrarySync.js"

const modifiedAt = "2026-11-01T10:00:00.000Z"

const file = (name: string): SynchronizeAbleItem => ({
  type: "file",
  name,
  modifiedAt,
  linkData: { fileId: name },
})

const folder = (
  name: string,
  items: SynchronizeAbleItem[],
  directives?: string[],
): SynchronizeAbleItem => ({
  type: "folder",
  name,
  modifiedAt,
  linkData: { fileId: name },
  items,
  ...(directives ? { directives } : {}),
})

const filesNamed = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) => file(`${prefix} ${index}.epub`))

const syncTree = (
  items: SynchronizeAbleItem[],
  storedCollections: CollectionDocType[] = [],
  {
    isPartial,
    findMovedLinks = findNoMovedLinks,
    beforeWrite,
    maxConcurrentItems = 10,
  }: {
    isPartial?: boolean
    findMovedLinks?: SourcePlugin["findMovedLinks"]
    beforeWrite?: (doc: CollectionDocType) => Promise<void>
    maxConcurrentItems?: number
  } = {},
) => {
  const { db, docsById } = createCollectionsDb(storedCollections, {
    beforeWrite,
  })
  const syncing = synchronizeFromLibrarySync(
    { items, isPartial },
    // The book and collection steps are mocked, and a moved book file keeps
    // its link data, so the sync reads no cover and nothing else from its
    // context.
    {
      dataSourceId: "library-sync",
      db,
      plugin: { findMovedLinks },
      syncReport: new SyncReport("library-sync", "reader@example.com"),
    } as unknown as Context,
    {} as unknown as CoversService,
    { maxConcurrentItems },
  )

  return { syncing, docsById }
}

const syncedAs = (
  collectionId: string,
  usesSameCredentials = true,
): SyncedCollection => ({ collectionId, usesSameCredentials })

const collectionNames = () =>
  mocks.syncCollection.mock.calls.map(([{ item }]) => item.name).toSorted()

const collectionParentNamesOf = (bookName: string) =>
  mocks.createOrUpdateBook.mock.calls
    .find(([{ item }]) => item.name === bookName)?.[0]
    .collectionParents.map((parent: SynchronizeAbleItem) => parent.name)

type BookSync = Parameters<typeof createOrUpdateBook>[0]

const joinCollectionParents = ({
  item,
  collectionParents,
  bookLists,
}: BookSync) => {
  for (const parent of collectionParents) {
    bookLists.add({
      rx_model: "obokucollection",
      listId: parent.name,
      bookId: `book-${item.name}`,
    })
  }
}

const movedLinkIdsOf = (bookName: string) =>
  mocks.createOrUpdateBook.mock.calls.find(
    ([{ item }]) => item.name === bookName,
  )?.[0].movedLinkIds

describe("synchronizeFromLibrarySync collections", () => {
  beforeEach(() => {
    mocks.createOrUpdateBook.mockReset()
    mocks.syncCollection.mockReset()
    mocks.syncCollection.mockImplementation(function syncCollectionNamed({
      item,
    }: {
      item: SynchronizeAbleItem
    }) {
      return Promise.resolve(syncedAs(item.name))
    })
  })

  it("joins a book only to the folders above it that are collections", async () => {
    await syncTree([
      folder("A", [folder("B", [folder("C", [file("x.epub")])])]),
      file("top.epub"),
    ]).syncing

    expect(collectionNames()).toEqual(["A"])
    expect(collectionParentNamesOf("x.epub")).toEqual(["A"])
    expect(collectionParentNamesOf("top.epub")).toEqual([])
  })

  it("syncs nothing that is ignored or under an ignored folder", async () => {
    await syncTree([
      folder("Drafts [oboku~ignore]", [file("draft.epub")]),
      file("notes [oboku~ignore].epub"),
      folder("Dune", [
        folder("Old [oboku~ignore]", [file("lost.epub")]),
        file("Dune.epub"),
      ]),
    ]).syncing

    expect(collectionNames()).toEqual(["Dune"])
    expect(
      mocks.createOrUpdateBook.mock.calls.map(([{ item }]) => item.name),
    ).toEqual(["Dune.epub"])
  })

  it("makes collections of the folders inside the folders stored as not a collection, and joins their books to them only", async () => {
    await syncTree([
      folder(
        "Koofr",
        [
          folder(
            "My Books",
            [folder("Dune", [file("Dune.epub")]), file("loose.epub")],
            ["no_collection"],
          ),
          folder("Comics", [file("Watchmen.cbz")]),
        ],
        ["no_collection"],
      ),
    ]).syncing

    expect(collectionNames()).toEqual(["Comics", "Dune"])
    expect(collectionParentNamesOf("Dune.epub")).toEqual(["Dune"])
    expect(collectionParentNamesOf("loose.epub")).toEqual([])
    expect(collectionParentNamesOf("Watchmen.cbz")).toEqual(["Comics"])
  })

  it("removes its library sync from the collections its run did not sync, and keeps the other library syncs", async () => {
    const { syncing, docsById } = syncTree(
      [folder("Dune", [file("Dune.epub")])],
      [
        collectionNamed("Dune", { librarySyncIds: ["library-sync"] }),
        collectionNamed("Sci-Fi", {
          librarySyncIds: ["library-sync", "other-sync"],
        }),
        collectionNamed("Comics", { librarySyncIds: ["library-sync"] }),
      ],
    )
    await syncing

    expect(docsById.get("Dune")?.librarySyncIds).toEqual(["library-sync"])
    expect(docsById.get("Sci-Fi")?.librarySyncIds).toEqual(["other-sync"])
    expect(docsById.get("Comics")?.librarySyncIds).toEqual([])
  })

  it("keeps its library sync on every collection when its run fails", async () => {
    mocks.createOrUpdateBook.mockRejectedValue(new Error("The book failed"))

    const { syncing, docsById } = syncTree(
      [folder("Dune", [file("Dune.epub")])],
      [collectionNamed("Comics", { librarySyncIds: ["library-sync"] })],
    )

    await expect(syncing).rejects.toThrow("The book failed")
    expect(docsById.get("Comics")?.librarySyncIds).toEqual(["library-sync"])
  })

  it("resolves once its books are in their collections", async () => {
    mocks.createOrUpdateBook.mockImplementation(joinCollectionParents)
    const heldWrite = new Subject<void>()
    const holdWrite = vi.fn(function holdWrite() {
      return firstValueFrom(heldWrite, { defaultValue: undefined })
    })
    const recordResolution = vi.fn()

    const { syncing, docsById } = syncTree(
      [folder("Dune", [file("Dune.epub"), file("Dune Messiah.epub")])],
      [collectionNamed("Dune")],
      { beforeWrite: holdWrite },
    )
    const resolving = syncing.then(recordResolution)
    await expect.poll(() => holdWrite).toHaveBeenCalledOnce()
    await new Promise(setImmediate)

    expect(recordResolution).not.toHaveBeenCalled()

    heldWrite.complete()
    await resolving

    expect(docsById.get("Dune")?.books.toSorted()).toEqual([
      "book-Dune Messiah.epub",
      "book-Dune.epub",
    ])
  })

  it("adds the books that synced to their collections when another book fails", async () => {
    const bookFailure = new Error("The book failed")
    mocks.createOrUpdateBook.mockImplementation(
      async function joinCollectionsOrFail(book: BookSync) {
        if (book.item.name === "broken.epub") throw bookFailure

        joinCollectionParents(book)
      },
    )

    const { syncing, docsById } = syncTree(
      [folder("Dune", [file("Dune.epub"), file("broken.epub")])],
      [collectionNamed("Dune")],
    )

    await expect(syncing).rejects.toBe(bookFailure)
    expect(docsById.get("Dune")?.books).toEqual(["book-Dune.epub"])
  })

  it("fails with the error of its run when it also cannot add its books to a collection", async () => {
    const bookFailure = new Error("The book failed")
    mocks.createOrUpdateBook.mockImplementation(
      async function joinCollectionsOrFail(book: BookSync) {
        if (book.item.name === "broken.epub") throw bookFailure

        joinCollectionParents(book)
      },
    )
    const refuseWrite = vi.fn(async function refuseWrite() {
      throw new Error("CouchDB refused the write")
    })

    const { syncing } = syncTree(
      [folder("Dune", [file("Dune.epub"), file("broken.epub")])],
      [collectionNamed("Dune")],
      { beforeWrite: refuseWrite },
    )

    await expect(syncing).rejects.toBe(bookFailure)
    expect(refuseWrite).toHaveBeenCalledOnce()
  })

  it("fails when it cannot add its books to a collection, and keeps its library sync on every collection", async () => {
    mocks.createOrUpdateBook.mockImplementation(joinCollectionParents)
    const writeFailure = new Error("CouchDB refused the write")

    const { syncing, docsById } = syncTree(
      [folder("Dune", [file("Dune.epub")])],
      [
        collectionNamed("Dune"),
        collectionNamed("Comics", { librarySyncIds: ["library-sync"] }),
      ],
      {
        beforeWrite: async function refuseDuneWrite(doc) {
          if (doc._id === "Dune") throw writeFailure
        },
      },
    )

    await expect(syncing).rejects.toBe(writeFailure)
    expect(docsById.get("Comics")?.librarySyncIds).toEqual(["library-sync"])
  })

  it("keeps its library sync on the collections that a partial listing lacks", async () => {
    const { syncing, docsById } = syncTree(
      [folder("Dune", [file("Dune.epub")])],
      [collectionNamed("Comics", { librarySyncIds: ["library-sync"] })],
      { isPartial: true },
    )
    await syncing

    expect(docsById.get("Comics")?.librarySyncIds).toEqual(["library-sync"])
  })

  it("returns once each collection that uses the credentials of the library sync", async () => {
    mocks.syncCollection.mockImplementation(function syncCollectionNamed({
      item,
    }: {
      item: SynchronizeAbleItem
    }) {
      return Promise.resolve(
        item.name === "Comics"
          ? syncedAs("Comics", false)
          : syncedAs("Shared collection"),
      )
    })

    const { syncing, docsById } = syncTree(
      [
        folder(
          "Koofr",
          [folder("Dune", []), folder("Dune again", [])],
          ["no_collection"],
        ),
        folder("Comics", []),
      ],
      [collectionNamed("Comics", { librarySyncIds: ["library-sync"] })],
    )

    await expect(syncing).resolves.toEqual(["Shared collection"])
    expect(docsById.get("Comics")?.librarySyncIds).toEqual(["library-sync"])
  })
})

describe("synchronizeFromLibrarySync limit", () => {
  beforeEach(() => {
    mocks.createOrUpdateBook.mockReset()
    mocks.syncCollection.mockReset()
    mocks.syncCollection.mockImplementation(function syncCollectionNamed({
      item,
    }: {
      item: SynchronizeAbleItem
    }) {
      return Promise.resolve(syncedAs(item.name))
    })
  })

  it.each([
    {
      shape: "one folder of 2,000 books",
      items: [folder("Library", filesNamed("Library", 2000))],
      bookCount: 2000,
    },
    {
      shape: "nested folders",
      items: [
        folder("Fantasy", [
          folder("Tolkien", [
            folder("The Hobbit", filesNamed("The Hobbit", 4)),
            ...filesNamed("Tolkien", 4),
          ]),
          ...filesNamed("Fantasy", 4),
        ]),
      ],
      bookCount: 12,
    },
    {
      shape: "several top-level items",
      items: [
        folder("Dune", filesNamed("Dune", 5)),
        folder("Comics", filesNamed("Comics", 5)),
        file("top.epub"),
      ],
      bookCount: 11,
    },
  ])(
    "syncs at most its limit of books at the same time in $shape",
    async ({ items, bookCount }) => {
      const releasedBookNames = new Subject<string>()
      mocks.createOrUpdateBook.mockImplementation(function holdBook({
        item,
      }: BookSync) {
        return firstValueFrom(
          releasedBookNames.pipe(filter((name) => name === item.name)),
          { defaultValue: undefined },
        )
      })

      const { syncing } = syncTree(items, [], { maxConcurrentItems: 3 })
      await expect.poll(() => mocks.createOrUpdateBook).toHaveBeenCalledTimes(3)
      await new Promise(setImmediate)

      expect(mocks.createOrUpdateBook).toHaveBeenCalledTimes(3)

      releasedBookNames.next(
        mocks.createOrUpdateBook.mock.calls[0]?.[0].item.name,
      )
      await expect.poll(() => mocks.createOrUpdateBook).toHaveBeenCalledTimes(4)
      await new Promise(setImmediate)

      expect(mocks.createOrUpdateBook).toHaveBeenCalledTimes(4)

      releasedBookNames.complete()
      await syncing

      expect(mocks.createOrUpdateBook).toHaveBeenCalledTimes(bookCount)
    },
  )

  it("counts the collections in its limit, and syncs no book before them", async () => {
    const releasedCollections = new Subject<void>()
    mocks.syncCollection.mockImplementation(function holdCollection({
      item,
    }: {
      item: SynchronizeAbleItem
    }) {
      return firstValueFrom(releasedCollections, {
        defaultValue: undefined,
      }).then(() => syncedAs(item.name))
    })

    const { syncing } = syncTree(
      [
        folder(
          "Koofr",
          ["Dune", "Comics", "Manga", "Poetry", "Plays"].map((name) =>
            folder(name, [file(`${name}.epub`)]),
          ),
          ["no_collection"],
        ),
      ],
      [],
      { maxConcurrentItems: 3 },
    )
    await expect.poll(() => mocks.syncCollection).toHaveBeenCalledTimes(3)
    await new Promise(setImmediate)

    expect(mocks.syncCollection).toHaveBeenCalledTimes(3)
    expect(mocks.createOrUpdateBook).not.toHaveBeenCalled()

    releasedCollections.complete()
    await syncing

    expect(collectionNames()).toEqual([
      "Comics",
      "Dune",
      "Manga",
      "Plays",
      "Poetry",
    ])
    expect(mocks.createOrUpdateBook).toHaveBeenCalledTimes(5)
  })

  it("syncs the books that had not started when a book fails, then fails with it", async () => {
    const bookFailure = new Error("The book failed")
    mocks.createOrUpdateBook.mockImplementation(async function failBroken({
      item,
    }: BookSync) {
      if (item.name === "broken.epub") throw bookFailure
    })

    const { syncing } = syncTree(
      [folder("Dune", [file("broken.epub"), ...filesNamed("Dune", 5)])],
      [],
      { maxConcurrentItems: 2 },
    )

    await expect(syncing).rejects.toBe(bookFailure)
    expect(mocks.createOrUpdateBook).toHaveBeenCalledTimes(6)
  })

  it("fails with the first failure to settle", async () => {
    const heldFailure = new Subject<void>()
    const firstFailure = new Error("Dune Messiah failed first")
    mocks.createOrUpdateBook.mockImplementation(async function failInTurn({
      item,
    }: BookSync) {
      if (item.name === "Dune Messiah.epub") throw firstFailure

      await firstValueFrom(heldFailure, { defaultValue: undefined })

      throw new Error("Dune failed last")
    })

    const { syncing } = syncTree(
      [folder("Dune", [file("Dune.epub"), file("Dune Messiah.epub")])],
      [],
      { maxConcurrentItems: 2 },
    )
    await expect.poll(() => mocks.createOrUpdateBook).toHaveBeenCalledTimes(2)
    heldFailure.complete()

    await expect(syncing).rejects.toBe(firstFailure)
  })

  it("syncs no book of a collection that fails, and syncs the other items", async () => {
    const collectionFailure = new Error("The collection failed")
    mocks.syncCollection.mockImplementation(async function failDune({
      item,
    }: {
      item: SynchronizeAbleItem
    }) {
      if (item.name === "Dune") throw collectionFailure

      return syncedAs(item.name)
    })

    const { syncing } = syncTree(
      [
        folder(
          "Koofr",
          [
            folder("Dune", [folder("Messiah", [file("Messiah.epub")])]),
            folder("Comics", [file("Watchmen.cbz")]),
          ],
          ["no_collection"],
        ),
      ],
      [],
    )

    await expect(syncing).rejects.toBe(collectionFailure)
    expect(collectionNames()).toEqual(["Comics", "Dune"])
    expect(
      mocks.createOrUpdateBook.mock.calls.map(([{ item }]) => item.name),
    ).toEqual(["Watchmen.cbz"])
  })

  it("syncs a file listed under two top-level items one time after the other", async () => {
    const releasedBook = new Subject<void>()
    mocks.createOrUpdateBook.mockImplementation(function holdBook() {
      return firstValueFrom(releasedBook, { defaultValue: undefined })
    })
    const dune = file("Dune.epub")

    const { syncing } = syncTree([
      folder("Sci-Fi", [dune]),
      folder("Classics", [dune]),
    ])
    await expect.poll(() => mocks.createOrUpdateBook).toHaveBeenCalledOnce()
    await new Promise(setImmediate)

    expect(mocks.createOrUpdateBook).toHaveBeenCalledOnce()

    releasedBook.complete()
    await syncing

    expect(mocks.createOrUpdateBook).toHaveBeenCalledTimes(2)
  })

  it("syncs the top-level items after one that fails", async () => {
    const bookFailure = new Error("The book failed")
    mocks.createOrUpdateBook.mockImplementation(async function failBroken({
      item,
    }: BookSync) {
      if (item.name === "broken.epub") throw bookFailure
    })

    const { syncing } = syncTree([
      folder("Dune", [file("broken.epub")]),
      folder("Comics", [file("Watchmen.cbz")]),
    ])

    await expect(syncing).rejects.toBe(bookFailure)
    expect(collectionParentNamesOf("Watchmen.cbz")).toEqual(["Comics"])
  })
})

describe("synchronizeFromLibrarySync moved book files", () => {
  beforeEach(() => {
    mocks.createOrUpdateBook.mockReset()
    mocks.syncCollection.mockReset()
    mocks.syncCollection.mockImplementation(function syncCollectionNamed({
      item,
    }: {
      item: SynchronizeAbleItem
    }) {
      return Promise.resolve(syncedAs(item.name))
    })
  })

  it("gives the moved book files to the sync of each book, at any depth", async () => {
    const linkOfDune: LinkDocTypeForSource<"DRIVE"> = {
      _id: "link-dune",
      _rev: "1-a",
      rxdbMeta: { lwt: 0 },
      rx_model: "link",
      type: "DRIVE",
      data: { fileId: "dune.epub" },
      book: "book-dune",
      modifiedAt: null,
      createdAt: "2026-10-01T10:00:00.000Z",
    }

    await syncTree(
      [
        folder("Fantasy", [folder("Dune", [file("dune.epub")])]),
        file("top.epub"),
      ],
      [],
      {
        findMovedLinks: async function findMovedDune() {
          return [{ link: linkOfDune, linkData: linkOfDune.data }]
        },
      },
    ).syncing

    expect(movedLinkIdsOf("dune.epub")).toEqual(new Set(["link-dune"]))
    expect(movedLinkIdsOf("top.epub")).toEqual(new Set(["link-dune"]))
  })
})
