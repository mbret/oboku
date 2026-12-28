import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { Logger } from "@nestjs/common"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"
import { openDownloadedArchive } from "./openDownloadedArchive.js"

const ONE_PAGE_RAR = path.join(import.meta.dirname, "fixtures", "one-page.rar")
const ONE_PAGE_ZIP = path.join(import.meta.dirname, "fixtures", "one-page.zip")
const ONE_PAGE_TXT = path.join(import.meta.dirname, "fixtures", "one-page.txt")
const KINDLE_BOOK = path.join(
  import.meta.dirname,
  "fixtures",
  "kindle-book.mobi",
)

/**
 * The Palm database lists the offset of its first record at byte 78, and the
 * MOBI header of that record holds the encryption type at byte 12
 * (https://wiki.mobileread.com/wiki/MOBI).
 */
const writeEncryptedKindleBook = async () => {
  const book = await fs.promises.readFile(KINDLE_BOOK)
  const firstRecordOffset = book.readUInt32BE(78)
  const mobipocketEncryption = 2
  book.writeUInt16BE(mobipocketEncryption, firstRecordOffset + 12)
  const directory = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), "oboku-kindle-"),
  )
  onTestFinished(function removeEncryptedKindleBook() {
    return fs.promises.rm(directory, { recursive: true })
  })
  const filePath = path.join(directory, "book.azw3")
  await fs.promises.writeFile(filePath, book)

  return filePath
}

describe("openDownloadedArchive", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("gives no archive and logs why when a file typed as an archive does not open", async () => {
    const log = vi.spyOn(Logger.prototype, "log")

    const archive = await openDownloadedArchive(ONE_PAGE_TXT, {
      name: "comic.cbz",
      contentType: "application/x-cbz",
    })

    expect(archive).toBeUndefined()
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("Could not open the file as an archive"),
    )
  })

  it("gives no archive and logs why for a Kindle book with DRM", async () => {
    const log = vi.spyOn(Logger.prototype, "log")

    const archive = await openDownloadedArchive(
      await writeEncryptedKindleBook(),
      { name: "book.azw3", contentType: undefined },
    )

    expect(archive).toBeUndefined()
    expect(log).toHaveBeenCalledWith(expect.stringContaining("(DRM)"))
  })

  it.each([
    ["zip", ONE_PAGE_ZIP, "comic.cbz", "application/x-cbz"],
    ["RAR", ONE_PAGE_RAR, "comic.cbr", "application/x-cbr"],
  ])(
    "opens a %s archive with the name and type given",
    async (_, filePath, name, contentType) => {
      const archive = await openDownloadedArchive(filePath, {
        name,
        contentType,
      })

      expect(archive).toMatchObject({
        filename: name,
        encodingFormat: contentType,
      })
    },
  )
})
