import { describe, expect, it } from "vitest"
import {
  getMimeTypeEssence,
  isFileSupported,
  isKindleFile,
  isPotentialZipFile,
} from "./contentType"

describe("getMimeTypeEssence", () => {
  it("drops the parameters and lowercases the type", () => {
    expect(getMimeTypeEssence("Application/X-RAR-Compressed; version=4")).toBe(
      "application/x-rar-compressed",
    )
  })
})

describe("isPotentialZipFile", () => {
  it("should recognise a zip type whatever its parameters and case", () => {
    expect(
      isPotentialZipFile({
        name: "no-extension",
        mimeType: "Application/EPUB+zip; version=3",
      }),
    ).toBe(true)
  })

  it("should not take a RAR type for a zip", () => {
    expect(
      isPotentialZipFile({
        name: "no-extension",
        mimeType: "application/vnd.rar",
      }),
    ).toBe(false)
  })
})

describe("isKindleFile", () => {
  it.each(["book.mobi", "book.AZW3", "book.azw", "book.prc"])(
    "recognises %s by its extension",
    (name) => {
      expect(isKindleFile({ name })).toBe(true)
    },
  )

  it.each([
    "application/x-mobipocket-ebook",
    "application/vnd.amazon.ebook",
    "application/vnd.amazon.mobi8-ebook",
    "application/x-mobi8-ebook",
  ])("recognises a book of type %s", (mimeType) => {
    expect(isKindleFile({ name: "no-extension", mimeType })).toBe(true)
  })

  it("does not take an EPUB for a Kindle book", () => {
    expect(
      isKindleFile({ name: "book.epub", mimeType: "application/epub+zip" }),
    ).toBe(false)
  })
})

describe("isFileSupported", () => {
  it("should accept supported extensions regardless of case", () => {
    expect(isFileSupported({ name: "MyBook.EPUB" })).toBe(true)
    expect(isFileSupported({ name: "comic.CBZ" })).toBe(true)
    expect(isFileSupported({ name: "document.Pdf" })).toBe(true)
  })

  it("should accept supported lowercase extensions", () => {
    expect(isFileSupported({ name: "MyBook.epub" })).toBe(true)
    expect(isFileSupported({ name: "comic.cbz" })).toBe(true)
    expect(isFileSupported({ name: "archive.zip" })).toBe(true)
    expect(isFileSupported({ name: "archive.rar" })).toBe(true)
  })

  it("should accept Kindle books", () => {
    expect(isFileSupported({ name: "book.mobi" })).toBe(true)
    expect(isFileSupported({ name: "book.azw3" })).toBe(true)
    expect(isFileSupported({ name: "book.azw" })).toBe(true)
    expect(isFileSupported({ name: "book.prc" })).toBe(true)
    expect(
      isFileSupported({
        name: "no-extension",
        mimeType: "application/x-mobipocket-ebook",
      }),
    ).toBe(true)
  })

  it("should accept a supported extension after a # or a ? in the name", () => {
    expect(isFileSupported({ name: "Batman #12.cbz" })).toBe(true)
    expect(isFileSupported({ name: "Why? Not.epub" })).toBe(true)
  })

  it("should accept supported mime types when the name is not recognized", () => {
    expect(
      isFileSupported({ name: "no-extension", mimeType: "application/pdf" }),
    ).toBe(true)
  })

  it("should accept a CBZ reported with its registered type when the name is not recognized", () => {
    expect(
      isFileSupported({
        name: "no-extension",
        mimeType: "application/vnd.comicbook+zip",
      }),
    ).toBe(true)
  })

  it("should accept a CBZ reported with Nextcloud's type when the name is not recognized", () => {
    expect(
      isFileSupported({
        name: "no-extension",
        mimeType: "application/comicbook+zip",
      }),
    ).toBe(true)
  })

  it("should accept a CBR reported with Nextcloud's type when the name is not recognized", () => {
    expect(
      isFileSupported({
        name: "no-extension",
        mimeType: "application/comicbook+rar",
      }),
    ).toBe(true)
  })

  it("should accept a supported mime type whatever its parameters", () => {
    expect(
      isFileSupported({
        name: "no-extension",
        mimeType: "application/x-rar-compressed; version=4",
      }),
    ).toBe(true)
  })

  it("should reject unsupported files", () => {
    expect(isFileSupported({ name: "movie.mkv" })).toBe(false)
    expect(isFileSupported({ name: "movie.MKV" })).toBe(false)
    expect(isFileSupported({ name: "no-extension" })).toBe(false)
    expect(isFileSupported({ name: "epub" })).toBe(false)
    expect(isFileSupported({})).toBe(false)
  })
})
