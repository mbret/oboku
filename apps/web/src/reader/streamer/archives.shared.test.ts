import { describe, expect, it, onTestFinished } from "vitest"
import { getArchiveForFile, isRarFile } from "./archives.shared"
import kindleBookUrl from "./fixtures/kindle-book.mobi?url"

describe("isRarFile", () => {
  it("recognizes a RAR archive by a type that carries parameters", () => {
    const file = new File([], "book", {
      type: "application/x-rar-compressed; version=4",
    })

    expect(isRarFile({ data: file })).toBe(true)
  })

  it("recognizes a CBR by Nextcloud's type", () => {
    const file = new File([], "book", { type: "application/comicbook+rar" })

    expect(isRarFile({ data: file })).toBe(true)
  })

  it("does not take a CBZ that Apache labels application/x-cbr for a RAR archive", () => {
    const file = new File([], "comic.cbz", { type: "application/x-cbr" })

    expect(isRarFile({ data: file })).toBe(false)
  })
})

describe("getArchiveForFile", () => {
  it("opens a Kindle book by its extension when its source gives no type", async () => {
    const kindleBook = await (await fetch(kindleBookUrl)).blob()

    const archive = await getArchiveForFile({
      data: new File([kindleBook], "book.azw3"),
    })
    onTestFinished(function closeArchive() {
      return archive.close()
    })

    expect(archive.encodingFormat).toBe("application/x-mobipocket-ebook")
    expect(archive.records.map(({ uri }) => uri)).toContain(
      "OEBPS/part0000.html",
    )
  })
})
