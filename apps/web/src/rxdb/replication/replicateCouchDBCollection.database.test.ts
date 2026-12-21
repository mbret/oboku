import {
  type BookDocType,
  createBookDefaults,
  emptyBookmark,
  ReadingStateState,
  type SettingsConnectorDocType,
  type StoredDirectives,
} from "@oboku/shared"
import { describe, expect, it } from "vitest"
import { openTestDatabase } from "../databases.fixture"
import type { Database } from "../databases.shared"
import {
  type CouchDb,
  createCouchDb,
  syncOnceWithCouchDb,
} from "./couchDb.fixture"

const BEFORE = "2026-12-01T09:00:00.000Z"
const EARLIER = "2026-12-01T10:00:00.000Z"
const LATER = "2026-12-01T11:00:00.000Z"

const syncBook = async (device: Database, couchDb: CouchDb, bookId: string) => {
  await syncOnceWithCouchDb(device, "book", couchDb)
  // The first pull can run before the push has merged; the second brings the
  // merged version.
  await syncOnceWithCouchDb(device, "book", couchDb)

  const book = await device.book.findOne(bookId).exec()

  if (!book) throw new Error(`The device has no book ${bookId}`)

  const syncedBook = book.toJSON()

  expect(couchDb.getDoc(bookId)).toMatchObject(syncedBook)

  return syncedBook
}

const openDeviceWithBook = async (fields: Partial<BookDocType> = {}) => {
  const couchDb = createCouchDb()
  const device = await openTestDatabase()
  const book = await device.book.post({ ...createBookDefaults(), ...fields })

  await syncOnceWithCouchDb(device, "book", couchDb)

  return { couchDb, device, book }
}

const mergeBookEdits = async ({
  before,
  onDevice,
  onCouchDb,
}: {
  before?: Partial<BookDocType>
  onDevice: Partial<BookDocType>
  onCouchDb: Partial<BookDocType>
}) => {
  const { couchDb, device, book } = await openDeviceWithBook(before)

  await book.incrementalPatch(onDevice)
  couchDb.patchDoc(book._id, onCouchDb)

  return syncBook(device, couchDb, book._id)
}

const readingAt = (
  progress: number,
  movedAt: string,
): Partial<BookDocType> => ({
  readingStateCurrentBookmarkLocation: `epubcfi(/6/${progress * 100})`,
  readingStateCurrentBookmarkLocationUpdatedAt: movedAt,
  readingStateCurrentBookmarkProgressPercent: progress,
  readingStateReachedProgressPercent: progress,
  readingStateCurrentState: ReadingStateState.Reading,
  readingStateUpdatedAt: movedAt,
})

const finishedAt = (movedAt: string): Partial<BookDocType> => ({
  ...readingAt(0.96, movedAt),
  readingStateReachedProgressPercent: 1,
  readingStateCurrentState: ReadingStateState.Finished,
})

const markedUnreadAt = (markedAt: string): Partial<BookDocType> => ({
  ...emptyBookmark,
  readingStateCurrentBookmarkLocationUpdatedAt: markedAt,
  readingStateReachedProgressPercent: 0,
  readingStateCurrentState: ReadingStateState.NotStarted,
  readingStateUpdatedAt: markedAt,
})

const postLibrarySync = (
  device: Database,
  directives: ReadonlyArray<StoredDirectives>,
) =>
  device.datasource.post({
    type: "dropbox",
    directives,
    lastSyncedAt: null,
    syncStatus: null,
    createdAt: BEFORE,
    modifiedAt: null,
  })

const webdavConnector = (id: string, username: string) =>
  ({
    id,
    type: "webdav",
    url: "https://nas.test",
    username,
    passwordAsSecretId: "secret",
  }) satisfies SettingsConnectorDocType

describe("a document changed on a device and on CouchDB between two syncs", () => {
  it("keeps the fields that each side changed", async () => {
    const book = await mergeBookEdits({
      onDevice: { tags: ["fantasy"], isNotInterested: true },
      onCouchDb: { isAttachedToDataSource: true, lastMetadataUpdatedAt: 42 },
    })

    expect(book).toMatchObject({
      tags: ["fantasy"],
      isNotInterested: true,
      isAttachedToDataSource: true,
      lastMetadataUpdatedAt: 42,
    })
  })

  it("keeps CouchDB's value of a field that both sides changed", async () => {
    const book = await mergeBookEdits({
      onDevice: { metadataFetchEnabled: true },
      onCouchDb: { metadataFetchEnabled: false },
    })

    expect(book.metadataFetchEnabled).toBe(false)
  })

  it("adds and removes the items of a list that each side added and removed", async () => {
    const book = await mergeBookEdits({
      before: { tags: ["comics", "fantasy", "to-read"] },
      onDevice: { tags: ["comics", "to-read", "on-device"] },
      onCouchDb: { tags: ["fantasy", "to-read", "on-couchdb"] },
    })

    expect(book.tags).toEqual(["to-read", "on-couchdb", "on-device"])
  })

  it("keeps the metadata entry of each side", async () => {
    const fileName = { type: "link", title: "dune.epub" } as const
    const renamedFile = { type: "link", title: "Dune.epub" } as const
    const userEntry = { type: "user", isbn: "9780441172719" } as const

    const book = await mergeBookEdits({
      before: { metadata: [fileName] },
      onDevice: { metadata: [fileName, userEntry] },
      onCouchDb: { metadata: [renamedFile] },
    })

    expect(book.metadata).toEqual([renamedFile, userEntry])
  })

  it("keeps the books that two devices added to one shelf", async () => {
    const couchDb = createCouchDb()
    const device = await openTestDatabase()
    const shelf = await device.obokucollection.post({
      books: ["dune"],
      createdAt: BEFORE,
      modifiedAt: null,
    })
    await syncOnceWithCouchDb(device, "obokucollection", couchDb)

    await shelf.incrementalPatch({ books: ["dune", "emma"] })
    couchDb.patchDoc(shelf._id, { books: ["dune", "dracula"] })
    await syncOnceWithCouchDb(device, "obokucollection", couchDb)

    expect(couchDb.getDoc(shelf._id).books).toEqual(["dune", "dracula", "emma"])
  })

  it("keeps the directives that each side set on the folders of a library sync", async () => {
    const couchDb = createCouchDb()
    const device = await openTestDatabase()
    const comics = { target: { fileId: "comics" }, directives: ["a"] }
    const changedComics = { target: { fileId: "comics" }, directives: ["b"] }
    const novels = { target: { fileId: "novels" }, directives: ["a"] }
    const librarySync = await postLibrarySync(device, [comics])
    await syncOnceWithCouchDb(device, "datasource", couchDb)

    await librarySync.incrementalPatch({ directives: [comics, novels] })
    couchDb.patchDoc(librarySync._id, { directives: [changedComics] })
    await syncOnceWithCouchDb(device, "datasource", couchDb)

    expect(couchDb.getDoc(librarySync._id).directives).toEqual([
      changedComics,
      novels,
    ])
  })

  it.each([
    {
      title: "read later on the device",
      onDevice: readingAt(0.8, LATER),
      onCouchDb: readingAt(0.5, EARLIER),
      expected: readingAt(0.8, LATER),
    },
    {
      title: "read later on CouchDB",
      onDevice: readingAt(0.8, EARLIER),
      onCouchDb: readingAt(0.5, LATER),
      expected: readingAt(0.5, LATER),
    },
    {
      title: "read after it was marked as unread",
      onDevice: markedUnreadAt(EARLIER),
      onCouchDb: readingAt(0.8, LATER),
      expected: readingAt(0.8, LATER),
    },
    {
      title: "marked as unread after it was read",
      onDevice: readingAt(0.8, EARLIER),
      onCouchDb: markedUnreadAt(LATER),
      expected: markedUnreadAt(LATER),
    },
    {
      title: "finished, then read somewhere else",
      onDevice: finishedAt(EARLIER),
      onCouchDb: readingAt(0.5, LATER),
      expected: {
        ...readingAt(0.5, LATER),
        readingStateCurrentState: ReadingStateState.Finished,
      },
    },
    {
      title: "finished, then marked as unread",
      onDevice: finishedAt(EARLIER),
      onCouchDb: markedUnreadAt(LATER),
      expected: markedUnreadAt(LATER),
    },
    {
      title: "finished before, then marked as unread",
      before: finishedAt(BEFORE),
      onDevice: markedUnreadAt(LATER),
      onCouchDb: finishedAt(EARLIER),
      expected: markedUnreadAt(LATER),
    },
  ])(
    "keeps the last reading position, whole: $title",
    async ({
      before = readingAt(0.3, BEFORE),
      onDevice,
      onCouchDb,
      expected,
    }) => {
      const book = await mergeBookEdits({ before, onDevice, onCouchDb })

      expect(book).toMatchObject(expected)
    },
  )

  it("does not bring back a refresh that the server has ended", async () => {
    const book = await mergeBookEdits({
      onDevice: { metadataUpdateStatus: "fetching" },
      onCouchDb: { lastMetadataUpdatedAt: 42 },
    })

    expect(book.metadataUpdateStatus).toBeNull()
  })

  it("ends a refresh that the device could not request", async () => {
    const book = await mergeBookEdits({
      before: { metadataUpdateStatus: "fetching" },
      onDevice: {
        metadataUpdateStatus: null,
        lastMetadataUpdateError: "unknown",
      },
      onCouchDb: { isAttachedToDataSource: true },
    })

    expect(book).toMatchObject({
      metadataUpdateStatus: null,
      lastMetadataUpdateError: "unknown",
    })
  })
})

describe("the connectors of the settings", () => {
  it("stay when a new device creates its settings before its first pull", async () => {
    const couchDb = createCouchDb()
    const connectors = [webdavConnector("nas", "ada")]
    couchDb.createDoc({ _id: "settings", rx_model: "settings", connectors })
    const newDevice = await openTestDatabase()

    await syncOnceWithCouchDb(newDevice, "settings", couchDb)

    expect(couchDb.getDoc("settings").connectors).toEqual(connectors)
  })

  it.each([
    {
      remover: "the device",
      onDevice: [webdavConnector("cloud", "ada")],
      onCouchDb: [webdavConnector("nas", "grace")],
    },
    {
      remover: "another device",
      onDevice: [
        webdavConnector("nas", "grace"),
        webdavConnector("cloud", "ada"),
      ],
      onCouchDb: [],
    },
  ])(
    "lose the one that $remover removed, even when the other side changed it",
    async ({ onDevice, onCouchDb }) => {
      const couchDb = createCouchDb()
      const device = await openTestDatabase()
      const settings = await device.settings.findOne("settings").exec()
      await settings?.incrementalPatch({
        connectors: [webdavConnector("nas", "ada")],
      })
      await syncOnceWithCouchDb(device, "settings", couchDb)

      await settings?.incrementalPatch({ connectors: onDevice })
      couchDb.patchDoc("settings", { connectors: onCouchDb })
      await syncOnceWithCouchDb(device, "settings", couchDb)

      expect(couchDb.getDoc("settings").connectors).toEqual([
        webdavConnector("cloud", "ada"),
      ])
    },
  )
})

describe("a document deleted on one side and changed on the other between two syncs", () => {
  it("stays deleted when the device edits a book that CouchDB deleted", async () => {
    const { couchDb, device, book } = await openDeviceWithBook()

    await book.incrementalPatch({ tags: ["fantasy"] })
    couchDb.deleteDoc(book._id)
    await syncOnceWithCouchDb(device, "book", couchDb)

    expect(couchDb.getDoc(book._id)._deleted).toBe(true)
    expect(await device.book.findOne(book._id).exec()).toBeNull()
  })

  it("is deleted when the device deletes a book that CouchDB changed", async () => {
    const { couchDb, device, book } = await openDeviceWithBook()

    await book.incrementalRemove()
    couchDb.patchDoc(book._id, { lastMetadataUpdatedAt: 42 })
    await syncOnceWithCouchDb(device, "book", couchDb)

    expect(couchDb.getDoc(book._id)._deleted).toBe(true)
    expect(await device.book.findOne(book._id).exec()).toBeNull()
  })

  it("stays deleted when both sides deleted it", async () => {
    const { couchDb, device, book } = await openDeviceWithBook()

    await book.incrementalRemove()
    couchDb.deleteDoc(book._id)
    await syncOnceWithCouchDb(device, "book", couchDb)

    expect(couchDb.getDoc(book._id)._deleted).toBe(true)
    expect(await device.book.findOne(book._id).exec()).toBeNull()
  })

  it("stays deleted when CouchDB deletes it while the device pushes its edit", async () => {
    const { couchDb, device, book } = await openDeviceWithBook()
    const deleteBeforeFirstWrite: CouchDb["fetchCouch"] = (request) => {
      const isWrite = String(request.input).includes("/_bulk_docs")

      if (isWrite && !couchDb.getDoc(book._id)._deleted) {
        couchDb.deleteDoc(book._id)
      }

      return couchDb.fetchCouch(request)
    }

    await book.incrementalPatch({ tags: ["fantasy"] })
    await syncOnceWithCouchDb(device, "book", {
      ...couchDb,
      fetchCouch: deleteBeforeFirstWrite,
    })

    expect(couchDb.getDoc(book._id)._deleted).toBe(true)
    expect(await device.book.findOne(book._id).exec()).toBeNull()
  })
})
