import type {
  ShelfDocType,
  ShelfFolders,
  LinkDocTypeForSource,
  StoredDirectives,
} from "@oboku/shared"
import { filter, firstValueFrom, Subject } from "rxjs"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { CoversService } from "../../covers/covers.service.js"
import { findNoMovedLinks } from "../../integrations/plugins/helpers.js"
import type {
  SourcePlugin,
  SynchronizeAbleItem,
} from "../../integrations/plugins/types.js"
import { shelfNamed, createShelvesDb } from "./shelves/shelvesDb.fixture.js"
import type { createOrUpdateBook } from "./books/createOrUpdateBook.js"
import type { SyncedShelf } from "./shelves/syncShelf.js"
import { SyncReport } from "./SyncReport.js"
import type { Context } from "./types.js"

const mocks = vi.hoisted(function createSyncMocks() {
  return { createOrUpdateBook: vi.fn(), syncShelf: vi.fn() }
})

vi.mock("./books/createOrUpdateBook.js", function mockCreateOrUpdateBook() {
  return { createOrUpdateBook: mocks.createOrUpdateBook }
})

vi.mock("./shelves/syncShelf.js", function mockSyncShelf() {
  return { syncShelf: mocks.syncShelf }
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
): SynchronizeAbleItem => ({
  type: "folder",
  name,
  modifiedAt,
  linkData: { fileId: name },
  items,
})

const filesNamed = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) => file(`${prefix} ${index}.epub`))

const syncTree = (
  items: SynchronizeAbleItem[],
  storedShelves: ShelfDocType[] = [],
  {
    isPartial,
    findMovedLinks = findNoMovedLinks,
    beforeWrite,
    maxConcurrentItems = 10,
    storedDirectives = [],
    shelfFolders,
  }: {
    isPartial?: boolean
    findMovedLinks?: SourcePlugin["findMovedLinks"]
    beforeWrite?: (doc: ShelfDocType) => Promise<void>
    maxConcurrentItems?: number
    storedDirectives?: StoredDirectives[]
    shelfFolders?: ShelfFolders
  } = {},
) => {
  const { db, docsById } = createShelvesDb(storedShelves, {
    beforeWrite,
  })
  const syncing = synchronizeFromLibrarySync(
    { items, isPartial },
    // The book and shelf steps are mocked, and a moved book file keeps
    // its link data, so the sync reads no cover and nothing else from its
    // context.
    {
      dataSourceId: "library-sync",
      db,
      plugin: { findMovedLinks },
      syncReport: new SyncReport("library-sync", "reader@example.com"),
      sourceType: "DRIVE",
      librarySync: { directives: storedDirectives, shelfFolders },
    } as unknown as Context,
    {} as unknown as CoversService,
    { maxConcurrentItems },
  )

  return { syncing, docsById }
}

const syncedAs = (
  shelfId: string,
  usesSameCredentials = true,
): SyncedShelf => ({ shelfId, usesSameCredentials })

const shelfNames = () =>
  mocks.syncShelf.mock.calls.map(([{ item }]) => item.name).toSorted()

const shelfParentNamesOf = (bookName: string) =>
  mocks.createOrUpdateBook.mock.calls
    .find(([{ item }]) => item.name === bookName)?.[0]
    .shelfParents.map((parent: SynchronizeAbleItem) => parent.name)

type BookSync = Parameters<typeof createOrUpdateBook>[0]

const joinShelfParents = ({ item, shelfParents, bookLists }: BookSync) => {
  for (const parent of shelfParents) {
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

describe("synchronizeFromLibrarySync shelves", () => {
  beforeEach(() => {
    mocks.createOrUpdateBook.mockReset()
    mocks.syncShelf.mockReset()
    mocks.syncShelf.mockImplementation(function syncShelfNamed({
      item,
    }: {
      item: SynchronizeAbleItem
    }) {
      return Promise.resolve(syncedAs(item.name))
    })
  })

  it("joins a book only to the folders above it that are shelves", async () => {
    await syncTree([
      folder("A", [folder("B", [folder("C", [file("x.epub")])])]),
      file("top.epub"),
    ]).syncing

    expect(shelfNames()).toEqual(["A"])
    expect(shelfParentNamesOf("x.epub")).toEqual(["A"])
    expect(shelfParentNamesOf("top.epub")).toEqual([])
  })

  it("joins a book only to the nearest folder above it that is a shelf", async () => {
    await syncTree(
      [
        folder("Comics", [
          file("Watchmen.cbz"),
          folder("Batman", [folder("1989", [file("Batman 01.cbz")])]),
        ]),
      ],
      [],
      {
        storedDirectives: [
          { target: { fileId: "Batman" }, directives: ["shelf"] },
        ],
      },
    ).syncing

    expect(shelfNames()).toEqual(["Batman", "Comics"])
    expect(shelfParentNamesOf("Batman 01.cbz")).toEqual(["Batman"])
    expect(shelfParentNamesOf("Watchmen.cbz")).toEqual(["Comics"])
  })

  it("makes a shelf of every folder, with its own books only, when the library sync asks for every folder", async () => {
    await syncTree(
      [
        folder("Sci-Fi", [
          file("Dune.epub"),
          folder("Asimov", [file("Foundation.epub")]),
        ]),
      ],
      [],
      { shelfFolders: "every-folder" },
    ).syncing

    expect(shelfNames()).toEqual(["Asimov", "Sci-Fi"])
    expect(shelfParentNamesOf("Dune.epub")).toEqual(["Sci-Fi"])
    expect(shelfParentNamesOf("Foundation.epub")).toEqual(["Asimov"])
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

    expect(shelfNames()).toEqual(["Dune"])
    expect(
      mocks.createOrUpdateBook.mock.calls.map(([{ item }]) => item.name),
    ).toEqual(["Dune.epub"])
  })

  it("makes shelves of the folders inside the folders stored as not a shelf, and joins their books to them only", async () => {
    await syncTree(
      [
        folder("Koofr", [
          folder("My Books", [
            folder("Dune", [file("Dune.epub")]),
            file("loose.epub"),
          ]),
          folder("Comics", [file("Watchmen.cbz")]),
        ]),
      ],
      [],
      {
        storedDirectives: [
          { target: { fileId: "Koofr" }, directives: ["no_collection"] },
          { target: { fileId: "My Books" }, directives: ["no_collection"] },
        ],
      },
    ).syncing

    expect(shelfNames()).toEqual(["Comics", "Dune"])
    expect(shelfParentNamesOf("Dune.epub")).toEqual(["Dune"])
    expect(shelfParentNamesOf("loose.epub")).toEqual([])
    expect(shelfParentNamesOf("Watchmen.cbz")).toEqual(["Comics"])
  })

  it("removes its library sync from the shelves its run did not sync, and keeps the other library syncs", async () => {
    const { syncing, docsById } = syncTree(
      [folder("Dune", [file("Dune.epub")])],
      [
        shelfNamed("Dune", { librarySyncIds: ["library-sync"] }),
        shelfNamed("Sci-Fi", {
          librarySyncIds: ["library-sync", "other-sync"],
        }),
        shelfNamed("Comics", { librarySyncIds: ["library-sync"] }),
      ],
    )
    await syncing

    expect(docsById.get("Dune")?.librarySyncIds).toEqual(["library-sync"])
    expect(docsById.get("Sci-Fi")?.librarySyncIds).toEqual(["other-sync"])
    expect(docsById.get("Comics")?.librarySyncIds).toEqual([])
  })

  it("keeps its library sync on every shelf when its run fails", async () => {
    mocks.createOrUpdateBook.mockRejectedValue(new Error("The book failed"))

    const { syncing, docsById } = syncTree(
      [folder("Dune", [file("Dune.epub")])],
      [shelfNamed("Comics", { librarySyncIds: ["library-sync"] })],
    )

    await expect(syncing).rejects.toThrow("The book failed")
    expect(docsById.get("Comics")?.librarySyncIds).toEqual(["library-sync"])
  })

  it("resolves once its books are in their shelves", async () => {
    mocks.createOrUpdateBook.mockImplementation(joinShelfParents)
    const heldWrite = new Subject<void>()
    const holdWrite = vi.fn(function holdWrite() {
      return firstValueFrom(heldWrite, { defaultValue: undefined })
    })
    const recordResolution = vi.fn()

    const { syncing, docsById } = syncTree(
      [folder("Dune", [file("Dune.epub"), file("Dune Messiah.epub")])],
      [shelfNamed("Dune")],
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

  it("adds the books that synced to their shelves when another book fails", async () => {
    const bookFailure = new Error("The book failed")
    mocks.createOrUpdateBook.mockImplementation(
      async function joinShelvesOrFail(book: BookSync) {
        if (book.item.name === "broken.epub") throw bookFailure

        joinShelfParents(book)
      },
    )

    const { syncing, docsById } = syncTree(
      [folder("Dune", [file("Dune.epub"), file("broken.epub")])],
      [shelfNamed("Dune")],
    )

    await expect(syncing).rejects.toBe(bookFailure)
    expect(docsById.get("Dune")?.books).toEqual(["book-Dune.epub"])
  })

  it("fails with the error of its run when it also cannot add its books to a shelf", async () => {
    const bookFailure = new Error("The book failed")
    mocks.createOrUpdateBook.mockImplementation(
      async function joinShelvesOrFail(book: BookSync) {
        if (book.item.name === "broken.epub") throw bookFailure

        joinShelfParents(book)
      },
    )
    const refuseWrite = vi.fn(async function refuseWrite() {
      throw new Error("CouchDB refused the write")
    })

    const { syncing } = syncTree(
      [folder("Dune", [file("Dune.epub"), file("broken.epub")])],
      [shelfNamed("Dune")],
      { beforeWrite: refuseWrite },
    )

    await expect(syncing).rejects.toBe(bookFailure)
    expect(refuseWrite).toHaveBeenCalledOnce()
  })

  it("fails when it cannot add its books to a shelf, and keeps its library sync on every shelf", async () => {
    mocks.createOrUpdateBook.mockImplementation(joinShelfParents)
    const writeFailure = new Error("CouchDB refused the write")

    const { syncing, docsById } = syncTree(
      [folder("Dune", [file("Dune.epub")])],
      [
        shelfNamed("Dune"),
        shelfNamed("Comics", { librarySyncIds: ["library-sync"] }),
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

  it("keeps its library sync on the shelves that a partial listing lacks", async () => {
    const { syncing, docsById } = syncTree(
      [folder("Dune", [file("Dune.epub")])],
      [shelfNamed("Comics", { librarySyncIds: ["library-sync"] })],
      { isPartial: true },
    )
    await syncing

    expect(docsById.get("Comics")?.librarySyncIds).toEqual(["library-sync"])
  })

  it("returns once each shelf that uses the credentials of the library sync", async () => {
    mocks.syncShelf.mockImplementation(function syncShelfNamed({
      item,
    }: {
      item: SynchronizeAbleItem
    }) {
      return Promise.resolve(
        item.name === "Comics"
          ? syncedAs("Comics", false)
          : syncedAs("Shared shelf"),
      )
    })

    const { syncing, docsById } = syncTree(
      [
        folder("Koofr [oboku~no_collection]", [
          folder("Dune", []),
          folder("Dune again", []),
        ]),
        folder("Comics", []),
      ],
      [shelfNamed("Comics", { librarySyncIds: ["library-sync"] })],
    )

    await expect(syncing).resolves.toEqual(["Shared shelf"])
    expect(docsById.get("Comics")?.librarySyncIds).toEqual(["library-sync"])
  })
})

describe("synchronizeFromLibrarySync limit", () => {
  beforeEach(() => {
    mocks.createOrUpdateBook.mockReset()
    mocks.syncShelf.mockReset()
    mocks.syncShelf.mockImplementation(function syncShelfNamed({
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

  it("counts the shelves in its limit, and syncs no book before them", async () => {
    const releasedShelves = new Subject<void>()
    mocks.syncShelf.mockImplementation(function holdShelf({
      item,
    }: {
      item: SynchronizeAbleItem
    }) {
      return firstValueFrom(releasedShelves, {
        defaultValue: undefined,
      }).then(() => syncedAs(item.name))
    })

    const { syncing } = syncTree(
      [
        folder(
          "Koofr [oboku~no_collection]",
          ["Dune", "Comics", "Manga", "Poetry", "Plays"].map((name) =>
            folder(name, [file(`${name}.epub`)]),
          ),
        ),
      ],
      [],
      { maxConcurrentItems: 3 },
    )
    await expect.poll(() => mocks.syncShelf).toHaveBeenCalledTimes(3)
    await new Promise(setImmediate)

    expect(mocks.syncShelf).toHaveBeenCalledTimes(3)
    expect(mocks.createOrUpdateBook).not.toHaveBeenCalled()

    releasedShelves.complete()
    await syncing

    expect(shelfNames()).toEqual(["Comics", "Dune", "Manga", "Plays", "Poetry"])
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

  it("syncs no book of a shelf that fails, and syncs the other items", async () => {
    const shelfFailure = new Error("The shelf failed")
    mocks.syncShelf.mockImplementation(async function failDune({
      item,
    }: {
      item: SynchronizeAbleItem
    }) {
      if (item.name === "Dune") throw shelfFailure

      return syncedAs(item.name)
    })

    const { syncing } = syncTree(
      [
        folder("Koofr [oboku~no_collection]", [
          folder("Dune", [folder("Messiah", [file("Messiah.epub")])]),
          folder("Comics", [file("Watchmen.cbz")]),
        ]),
      ],
      [],
    )

    await expect(syncing).rejects.toBe(shelfFailure)
    expect(shelfNames()).toEqual(["Comics", "Dune"])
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
    expect(shelfParentNamesOf("Watchmen.cbz")).toEqual(["Comics"])
  })
})

describe("synchronizeFromLibrarySync moved book files", () => {
  beforeEach(() => {
    mocks.createOrUpdateBook.mockReset()
    mocks.syncShelf.mockReset()
    mocks.syncShelf.mockImplementation(function syncShelfNamed({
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
