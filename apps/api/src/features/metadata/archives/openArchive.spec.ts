import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { crc32 } from "node:zlib"
import { TextReader, Uint8ArrayWriter, ZipWriter } from "@zip.js/zip.js"
import { describe, expect, it, onTestFinished } from "vitest"
import { getBookMetadataFields } from "@oboku/shared"
import { getArchiveFileRecordByUri } from "@prose-reader/archive-reader"
import sharp from "sharp"
import { getMetadataFromArchive } from "./getMetadataFromArchive.js"
import { openArchive } from "./openArchive.js"

const ONE_PAGE_RAR = path.join(import.meta.dirname, "fixtures", "one-page.rar")
const ONE_PAGE_ZIP = path.join(import.meta.dirname, "fixtures", "one-page.zip")
const ONE_PAGE_TXT = path.join(import.meta.dirname, "fixtures", "one-page.txt")
const COMIC_BOOK_INFO_CBZ = path.join(
  import.meta.dirname,
  "fixtures",
  "comicbookinfo-comment.cbz",
)
const ONE_PAGE_TRAILING_NEWLINE_ZIP = path.join(
  import.meta.dirname,
  "fixtures",
  "one-page-trailing-newline.zip",
)
const NESTED_ZIP_AND_COMMENT_ZIP = path.join(
  import.meta.dirname,
  "fixtures",
  "nested-zip-and-comment.zip",
)
const KINDLE_BOOK = path.join(
  import.meta.dirname,
  "fixtures",
  "kindle-book.mobi",
)

const writeTemporaryArchive = async (archive: Uint8Array) => {
  const directory = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), "oboku-archive-"),
  )
  onTestFinished(function removeArchive() {
    return fs.promises.rm(directory, { recursive: true })
  })
  const filePath = path.join(directory, "archive")
  await fs.promises.writeFile(filePath, archive)

  return filePath
}

/**
 * The uncompressed size of an entry sits at byte 22 of its local header and at
 * byte 24 of its central directory header
 * (https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT, 4.3.7 and
 * 4.3.12).
 */
const createZipDeclaring4Bytes = async () => {
  const zipWriter = new ZipWriter(new Uint8ArrayWriter(), {
    dataDescriptor: false,
    useWebWorkers: false,
  })
  await zipWriter.add("page-1.txt", new TextReader("first page"))
  const zip = Buffer.from(await zipWriter.close())
  const centralDirectoryHeader = zip.lastIndexOf("PK\x01\x02", "latin1")
  zip.writeUInt32LE(4, 22)
  zip.writeUInt32LE(4, centralDirectoryHeader + 24)

  return zip
}

/**
 * In a RAR 4 archive, the header of the first file follows the signature (7
 * bytes) and the archive header (13 bytes). It starts with the low 16 bits of
 * the CRC32 of its other bytes, and holds its own size at byte 5 and the
 * uncompressed size of the file at byte 11
 * (https://codedread.github.io/bitjs/docs/unrar.html).
 */
const createRarDeclaring4Bytes = async () => {
  const rar = await fs.promises.readFile(ONE_PAGE_RAR)
  const fileHeader = rar.subarray(20, 20 + rar.readUInt16LE(20 + 5))
  fileHeader.writeUInt32LE(4, 11)
  fileHeader.writeUInt16LE(crc32(fileHeader.subarray(2)) & 0xffff, 0)

  return rar
}

describe("openArchive", () => {
  it("opens a file starting with the RAR signature as a RAR archive", async () => {
    const archive = await openArchive(ONE_PAGE_RAR)

    expect(archive.records.map((record) => record.uri)).toEqual(["page-1.txt"])
  })

  it("opens any other file as a zip archive", async () => {
    const archive = await openArchive(ONE_PAGE_ZIP)

    expect(archive.records.map((record) => record.uri)).toEqual(["page-1.txt"])
  })

  it("opens a zip whose comment holds ComicBookInfo tags", async () => {
    const archive = await openArchive(COMIC_BOOK_INFO_CBZ)

    expect(archive.records.map((record) => record.uri)).toEqual([
      "ComicInfo.xml",
      "page-001.txt",
    ])
  })

  it("reads the metadata of a zip whose comment holds ComicBookInfo tags", async () => {
    const archive = await openArchive(COMIC_BOOK_INFO_CBZ, {
      name: "comic.cbz",
    })

    const { title } = getBookMetadataFields(
      await getMetadataFromArchive(archive),
    )

    expect(title).toBe("Tagged Title")
  })

  it("does not mistake the end of a stored nested zip for its own", async () => {
    const archive = await openArchive(NESTED_ZIP_AND_COMMENT_ZIP)

    expect(archive.records.map((record) => record.uri)).toEqual([
      "page-1.txt",
      "nested.zip",
    ])
  })

  it("opens a zip followed by trailing bytes", async () => {
    const archive = await openArchive(ONE_PAGE_TRAILING_NEWLINE_ZIP)

    expect(archive.records.map((record) => record.uri)).toEqual(["page-1.txt"])
  })

  it.each([
    ["zip", createZipDeclaring4Bytes, "Invalid uncompressed size"],
    ["RAR", createRarDeclaring4Bytes, "Archive header or data are damaged"],
  ])(
    "fails to read a %s entry that expands past the size it declares",
    async (_, createArchiveDeclaring4Bytes, failure) => {
      const archive = await openArchive(
        await writeTemporaryArchive(await createArchiveDeclaring4Bytes()),
      )

      const page = getArchiveFileRecordByUri(archive, "page-1.txt")

      expect(page?.size).toBe(4)
      await expect(page?.arrayBuffer()).rejects.toThrow(failure)
    },
  )

  it("rejects a file that is neither a RAR nor a zip archive", async () => {
    await expect(openArchive(ONE_PAGE_TXT)).rejects.toThrow()
  })

  it("gives the archive the name and type of the file it came from", async () => {
    const rarArchive = await openArchive(ONE_PAGE_RAR, {
      name: "comic.cbr",
      encodingFormat: "application/x-cbr",
    })
    const zipArchive = await openArchive(ONE_PAGE_ZIP, {
      name: "comic.cbz",
      encodingFormat: "application/x-cbz",
    })

    expect(rarArchive).toMatchObject({
      filename: "comic.cbr",
      encodingFormat: "application/x-cbr",
    })
    expect(zipArchive).toMatchObject({
      filename: "comic.cbz",
      encodingFormat: "application/x-cbz",
    })
  })

  it.each([
    ["its name", { name: "Book.AZW3", encodingFormat: undefined }],
    [
      "its type",
      { name: "Book", encodingFormat: "application/x-mobipocket-ebook" },
    ],
  ])("opens a Kindle book by %s", async (_, options) => {
    const archive = await openArchive(KINDLE_BOOK, options)

    expect(archive.filename).toBe(options.name)
    expect(archive.records.map((record) => record.uri)).toContain(
      "OEBPS/content.opf",
    )
  })

  it("reads the title, the author and the cover of a Kindle book", async () => {
    const archive = await openArchive(KINDLE_BOOK, { name: "book.mobi" })

    const { title, authors, coverLink } = getBookMetadataFields(
      await getMetadataFromArchive(archive),
    )
    const cover = await getArchiveFileRecordByUri(
      archive,
      coverLink ?? "",
    )?.arrayBuffer()

    expect(title).toBe("Le voyage d’Éloïse")
    expect(authors).toEqual(["Zoé Martin"])
    expect(cover && (await sharp(cover).metadata()).format).toBe("gif")
  })
})
