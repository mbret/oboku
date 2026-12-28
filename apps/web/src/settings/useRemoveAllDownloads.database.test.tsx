import { createBookDefaults, PLUGIN_FILE_TYPE } from "@oboku/shared"
import { renderHook } from "@testing-library/react"
import {
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest"
import { activateLocale } from "../i18n/activateLocale"
import type { Database } from "../rxdb"
import { openAppTestDatabase } from "../rxdb/appDatabase.fixture"
import { dexieDb } from "../rxdb/dexie"
import { useRemoveAllDownloads } from "./useRemoveAllDownloads"

function storeFile(id: string) {
  return dexieDb.downloads.put({
    id,
    data: new Blob(["book"]),
    filename: `${id}.epub`,
  })
}

async function addStoredBook(
  database: Database,
  link: Parameters<Database["link"]["safeInsert"]>[0],
) {
  const { _id: linkId } = await database.link.safeInsert(link)
  const { _id: bookId } = await database.book.post({
    ...createBookDefaults(),
    links: [linkId],
  })
  await storeFile(bookId)

  return bookId
}

const linkDates = { createdAt: new Date().toISOString(), modifiedAt: null }

describe("useRemoveAllDownloads", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  afterEach(async function clearStoredFiles() {
    vi.restoreAllMocks()
    await dexieDb.downloads.clear()
  })

  it("deletes the files without a book with the downloads, and keeps the books added from the device", async () => {
    const { database, wrapper } = await openAppTestDatabase()
    await addStoredBook(database, {
      ...linkDates,
      book: null,
      type: "URI",
      data: { url: "https://example.com/book.epub" },
    })
    const deviceBookId = await addStoredBook(database, {
      ...linkDates,
      book: null,
      type: PLUGIN_FILE_TYPE,
      data: { filename: "book.epub" },
    })
    await storeFile("no-book")
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true)
    const { result, unmount } = renderHook(useRemoveAllDownloads, { wrapper })
    onTestFinished(unmount)

    await result.current.mutateAsync({ fileIdsWithoutBook: ["no-book"] })

    expect(confirm).toHaveBeenCalledWith(
      expect.stringContaining(
        "This includes 1 file not linked to your current library. Files that another account added from this device cannot be downloaded again.",
      ),
    )
    expect(await dexieDb.downloads.toCollection().primaryKeys()).toEqual([
      deviceBookId,
    ])
  })
})
