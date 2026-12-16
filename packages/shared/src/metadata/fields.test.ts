import type { ResolvedCollection } from "@prose-reader/archive-reader"
import { describe, expect, it } from "vitest"
import { getBookMetadataFields, getBookMetadataIdentifiers } from "./fields"

describe("getBookMetadataFields, for a file entry holding archive-reader's metadata", () => {
  const fields = getBookMetadataFields({
    type: "file",
    version: 5,
    contentType: "application/epub+zip",
    metadata: {
      titles: [{ value: "The Final Empire", type: "main" }],
      contributors: [
        { name: "Brandon Sanderson", roles: ["author"] },
        { name: "Isaac Stewart", roles: ["illustrator"] },
      ],
      cover: { uri: "OEBPS/cover.jpg", confidence: "derived" },
      identifiers: [{ scheme: "ISBN", value: "9780765311788" }],
      publication: {
        edition: { publisher: "Tor Books" },
        original: { date: { year: 2006, month: 7 } },
      },
      languages: ["en"],
      subjects: [],
      belongsTo: { series: [] },
    },
  })

  it("reads the title, the authors and the identifiers", () => {
    expect(fields.title).toBe("The Final Empire")
    expect(fields.authors).toEqual(["Brandon Sanderson"])
    expect(fields.isbn).toBe("9780765311788")
  })

  it("keeps the cover with how the container named it", () => {
    expect(fields.coverLink).toBe("OEBPS/cover.jpg")
    expect(fields.coverConfidence).toBe("derived")
    expect(fields.contentType).toBe("application/epub+zip")
  })

  it("falls back to the original publication for what the edition does not state", () => {
    expect(fields.publisher).toBe("Tor Books")
    expect(fields.date).toEqual({ year: 2006, month: 7 })
  })

  it("leaves out empty lists", () => {
    expect(fields.languages).toEqual(["en"])
    expect(fields.subjects).toBeUndefined()
    expect(fields.series).toBeUndefined()
  })
})

describe("getBookMetadataFields, for the series an entry states", () => {
  it("reads the series of a file as the file states them", () => {
    expect(
      getBookMetadataFields({
        type: "file",
        version: 5,
        metadata: {
          belongsTo: {
            series: [{ name: "Berserk", position: 3, total: 41 }],
            collection: [{ name: "Dark Horse Manga" }],
          },
        },
      }).series,
    ).toEqual([{ name: "Berserk", position: 3, total: 41 }])
  })

  it("reads the series of a catalog match", () => {
    const series: ResolvedCollection[] = [
      {
        identifiers: [{ scheme: "GoogleBooks", value: "X6qZGgAAABDHsM" }],
        position: 3,
      },
    ]

    expect(
      getBookMetadataFields({
        type: "catalog",
        version: 1,
        providerId: "googleBooks",
        score: 1,
        accepted: true,
        signals: [],
        metadata: { belongsTo: { series } },
      }).series,
    ).toEqual(series)
  })
})

describe("getBookMetadataFields, for a catalog match", () => {
  const fields = getBookMetadataFields({
    type: "catalog",
    version: 1,
    providerId: "openLibrary",
    score: 1,
    accepted: true,
    signals: [],
    metadata: {
      titles: [{ value: "Mistborn" }],
      description: "Ash falls from the sky.",
      aggregateRating: { value: 4.2, count: 120 },
      cover: {
        uri: "https://covers.openlibrary.org/b/id/1-L.jpg",
        confidence: "derived",
      },
    },
  })

  it("reads the record's fields", () => {
    expect(fields.title).toBe("Mistborn")
    expect(fields.description).toBe("Ash falls from the sky.")
    expect(fields.rating).toBe(4.2)
    expect(fields.coverLink).toBe("https://covers.openlibrary.org/b/id/1-L.jpg")
  })

  it("does not claim a cover confidence, which only the file can state", () => {
    expect(fields.coverConfidence).toBeUndefined()
  })
})

describe("getBookMetadataFields, for flat entries", () => {
  it("reads a legacy catalog entry as it is stored", () => {
    expect(
      getBookMetadataFields({
        type: "googleBookApi",
        title: "BLAME! Vol 1",
        formatType: ["comics", "manga"],
      }),
    ).toEqual({ title: "BLAME! Vol 1", formatType: ["comics", "manga"] })
  })

  it("reads a legacy file entry as it is stored", () => {
    expect(
      getBookMetadataFields({
        type: "file",
        coverLink: "p001.avif",
        coverConfidence: "assumed",
      }),
    ).toEqual({ coverLink: "p001.avif", coverConfidence: "assumed" })
  })

  it("reads link and user entries as they are stored", () => {
    expect(
      getBookMetadataFields({ type: "link", title: "Mistborn.epub" }),
    ).toEqual({ title: "Mistborn.epub" })
    expect(getBookMetadataFields({ type: "user", isbn: "123" })).toEqual({
      isbn: "123",
    })
  })
})

describe("getBookMetadataIdentifiers", () => {
  const identifiers = [
    { scheme: "ISBN", value: "9780765311788" },
    { scheme: "DOI", value: "10.1000/182" },
    { scheme: "AcmeCatalog", value: "42" },
  ]

  it("reads every identifier of a file entry, in the schemes the file states", () => {
    expect(
      getBookMetadataIdentifiers({
        type: "file",
        version: 5,
        metadata: { identifiers },
      }),
    ).toEqual(identifiers)
  })

  it("reads every identifier of a catalog match", () => {
    expect(
      getBookMetadataIdentifiers({
        type: "catalog",
        version: 1,
        providerId: "openLibrary",
        score: 1,
        accepted: true,
        signals: [],
        metadata: { identifiers },
      }),
    ).toEqual(identifiers)
  })

  it("reads the ISBN and the Google Books id of a legacy file entry", () => {
    expect(
      getBookMetadataIdentifiers({
        type: "file",
        isbn: "9780765311788",
        googleVolumeId: "zyTCAlFPjgYC",
      }),
    ).toEqual([
      { scheme: "ISBN", value: "9780765311788" },
      { scheme: "GoogleBooks", value: "zyTCAlFPjgYC" },
    ])
  })

  it("reads none from an entry that states none", () => {
    expect(
      getBookMetadataIdentifiers({ type: "file", version: 5, metadata: {} }),
    ).toEqual([])
    expect(
      getBookMetadataIdentifiers({ type: "googleBookApi", title: "Mistborn" }),
    ).toEqual([])
  })
})
