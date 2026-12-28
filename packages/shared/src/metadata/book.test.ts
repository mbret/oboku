import type { ResolvedCollection } from "@prose-reader/archive-reader"
import { describe, expect, it } from "vitest"
import {
  type BookTitleFormat,
  getBookMetadataEntryFields,
  getMetadataFromBook,
} from "./book"
import type { BookMetadata } from "./index"

const format: BookTitleFormat = {
  formatVolumeTitle(title, position) {
    return `${title} Vol ${position}`
  },
}

const link: BookMetadata = {
  type: "link",
  title: "Mistborn [oboku~isbn~42].epub",
}

const file: BookMetadata = {
  type: "file",
  version: 5,
  contentType: "application/epub+zip",
  metadata: {
    titles: [{ value: "The Final Empire" }],
    identifiers: [{ scheme: "ISBN", value: "9780765311788" }],
  },
}

const catalog: BookMetadata = {
  type: "catalog",
  version: 1,
  providerId: "googleBooks",
  score: 1,
  accepted: true,
  signals: [],
  metadata: {
    titles: [{ value: "Mistborn: The Final Empire" }],
    description: "Ash falls from the sky.",
  },
}

describe("getMetadataFromBook, with entries in prose-reader's shapes", () => {
  it("merges the file above the catalog by default", () => {
    const metadata = getMetadataFromBook(
      { metadata: [link, catalog, file] },
      format,
    )

    expect(metadata.title).toBe("The Final Empire")
    expect(metadata.description).toBe("Ash falls from the sky.")
  })

  it("puts the catalog first when the book says so", () => {
    expect(
      getMetadataFromBook(
        {
          metadata: [link, catalog, file],
          metadataSourcePriority: ["catalog", "file"],
        },
        format,
      ).title,
    ).toBe("Mistborn: The Final Empire")
  })

  it("reads the catalog's legacy name in a priority older versions wrote", () => {
    expect(
      getMetadataFromBook(
        {
          metadata: [link, catalog, file],
          metadataSourcePriority: ["googleBookApi", "file"],
        },
        format,
      ).title,
    ).toBe("Mistborn: The Final Empire")
  })

  it("keeps the filename's directives above the file", () => {
    expect(getMetadataFromBook({ metadata: [link, file] }, format).isbn).toBe(
      "42",
    )
  })

  it("takes the file's description over the catalog's", () => {
    const fileWithDescription: BookMetadata = {
      type: "file",
      version: 5,
      metadata: { description: "<p>The Lord Ruler reigns.</p>" },
    }

    expect(
      getMetadataFromBook(
        { metadata: [link, catalog, fileWithDescription] },
        format,
      ).description,
    ).toBe("<p>The Lord Ruler reigns.</p>")
  })
})

describe("getMetadataFromBook, for the authors several sources name", () => {
  const authors = (...names: string[]) =>
    names.map((name) => ({ name, roles: ["author"] }))

  const fileByFrank: BookMetadata = {
    type: "file",
    version: 5,
    metadata: {
      titles: [{ value: "Dune" }],
      contributors: authors("Frank Herbert"),
    },
  }

  const catalogByBoth: BookMetadata = {
    type: "catalog",
    version: 1,
    providerId: "googleBooks",
    score: 1,
    accepted: true,
    signals: [],
    metadata: {
      titles: [{ value: "Dune" }],
      contributors: authors("Frank Herbert", "Brian Herbert"),
    },
  }

  it("takes them from the highest source that names any", () => {
    expect(
      getMetadataFromBook({ metadata: [catalogByBoth, fileByFrank] }, format)
        .authors,
    ).toEqual(["Frank Herbert"])
  })

  it("takes the catalog's when the book puts the catalog first", () => {
    expect(
      getMetadataFromBook(
        {
          metadata: [catalogByBoth, fileByFrank],
          metadataSourcePriority: ["catalog", "file"],
        },
        format,
      ).authors,
    ).toEqual(["Frank Herbert", "Brian Herbert"])
  })
})

describe("getMetadataFromBook, with entries stored before", () => {
  const legacyFile: BookMetadata = { type: "file", title: "The Final Empire" }
  const legacyCatalog: BookMetadata = {
    type: "googleBookApi",
    title: "Mistborn: The Final Empire",
    description: "Ash falls from the sky.",
  }

  it("merges them as the file and the catalog", () => {
    const metadata = getMetadataFromBook(
      {
        metadata: [link, legacyCatalog, legacyFile],
      },
      format,
    )

    expect(metadata.title).toBe("The Final Empire")
    expect(metadata.description).toBe("Ash falls from the sky.")
  })

  it("ranks a legacy catalog entry where the priority puts the catalog", () => {
    expect(
      getMetadataFromBook(
        {
          metadata: [link, legacyCatalog, legacyFile],
          metadataSourcePriority: ["catalog", "file"],
        },
        format,
      ).title,
    ).toBe("Mistborn: The Final Empire")
  })

  it("leaves a list or a date an entry stores empty to a lower source", () => {
    const legacyFileWithEmptyFields: BookMetadata = {
      type: "file",
      title: "Dune",
      authors: [],
      subjects: [],
      date: {},
    }
    const legacyCatalogByFrank: BookMetadata = {
      type: "googleBookApi",
      authors: ["Frank Herbert"],
      subjects: ["Fiction"],
      date: { year: 1965 },
    }

    const metadata = getMetadataFromBook(
      { metadata: [legacyCatalogByFrank, legacyFileWithEmptyFields] },
      format,
    )

    expect(metadata.authors).toEqual(["Frank Herbert"])
    expect(metadata.subjects).toEqual(["Fiction"])
    expect(metadata.date).toEqual({ year: 1965 })
  })
})

const catalogTitle = (title: string, position: number | undefined) => {
  const entry: BookMetadata = {
    type: "catalog",
    version: 1,
    providerId: "googleBooks",
    score: 1,
    accepted: true,
    signals: [],
    metadata: {
      titles: [{ value: title }],
      ...(position !== undefined && {
        belongsTo: { series: [{ position }] },
      }),
    },
  }

  return getBookMetadataEntryFields(entry, format).title
}

describe("getBookMetadataEntryFields, for a catalog match of a series volume", () => {
  it("adds the volume number the title leaves out", () => {
    expect(catalogTitle("BLAME!", 3)).toBe("BLAME! Vol 3")
  })

  it("keeps a title that already states the volume number", () => {
    expect(catalogTitle("BLAME! Vol. 3", 3)).toBe("BLAME! Vol. 3")
    expect(catalogTitle("Naruto 03", 3)).toBe("Naruto 03")
  })

  it("keeps the title of a book outside a series", () => {
    expect(catalogTitle("Dune", undefined)).toBe("Dune")
  })
})

describe("getMetadataFromBook, for the series several sources state", () => {
  const googleSeries = (
    seriesId: string,
    position: number,
  ): ResolvedCollection => ({
    identifiers: [{ scheme: "GoogleBooks", value: seriesId }],
    position,
  })

  const fileInBerserk: BookMetadata = {
    type: "file",
    version: 5,
    metadata: {
      titles: [{ value: "Berserk 3" }],
      belongsTo: { series: [{ name: "Berserk", position: 3 }] },
    },
  }

  const catalogMatch = (series: ResolvedCollection[]): BookMetadata => ({
    type: "catalog",
    version: 1,
    providerId: "googleBooks",
    score: 1,
    accepted: true,
    signals: [],
    metadata: {
      titles: [{ value: "Berserk Volume 3" }],
      belongsTo: { series },
    },
  })

  it("takes the series a catalog identifies over the file's, whatever the priority", () => {
    const catalogInGoogleSeries = catalogMatch([
      googleSeries("X6qZGgAAABDHsM", 3),
    ])

    expect(
      getMetadataFromBook(
        { metadata: [fileInBerserk, catalogInGoogleSeries] },
        format,
      ).series,
    ).toEqual([googleSeries("X6qZGgAAABDHsM", 3)])
  })

  it("takes the series stated by name from the highest source when none is identified", () => {
    const catalogInDeluxe = catalogMatch([
      { name: "Berserk Deluxe Edition", position: 1 },
    ])

    expect(
      getMetadataFromBook(
        { metadata: [catalogInDeluxe, fileInBerserk] },
        format,
      ).series,
    ).toEqual([{ name: "Berserk", position: 3 }])
    expect(
      getMetadataFromBook(
        {
          metadata: [catalogInDeluxe, fileInBerserk],
          metadataSourcePriority: ["catalog", "file"],
        },
        format,
      ).series,
    ).toEqual([{ name: "Berserk Deluxe Edition", position: 1 }])
  })

  it("keeps the file's series over a catalog that comes first and states a position only", () => {
    expect(
      getMetadataFromBook(
        {
          metadata: [catalogMatch([{ position: 3 }]), fileInBerserk],
          metadataSourcePriority: ["catalog", "file"],
        },
        format,
      ).series,
    ).toEqual([{ name: "Berserk", position: 3 }])
  })

  it("states no series when no source does", () => {
    expect(
      getMetadataFromBook({ metadata: [link, catalog, file] }, format).series,
    ).toBeUndefined()
  })
})
