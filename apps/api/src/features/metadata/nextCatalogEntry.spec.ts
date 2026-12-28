import type {
  CatalogMetadata,
  LegacyGoogleBookApiMetadata,
} from "@oboku/shared"
import {
  FETCHED_METADATA_VERSION,
  type FetchedMetadata,
  type MetadataMatch,
} from "@prose-reader/metadata-fetcher"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { nextCatalogEntry } from "./nextCatalogEntry.js"

const NOW = "2026-12-22T10:00:00.000Z"

const titleMatch: MetadataMatch = {
  providerId: "openLibrary",
  score: 0.8,
  accepted: true,
  signals: [
    { field: "title", score: 1, weight: 0.8, query: "Dune", candidate: "Dune" },
  ],
  metadata: { titles: [{ value: "Dune" }] },
  id: "/works/OL893415W",
}

const isbnMatch: MetadataMatch = {
  providerId: "googleBooks",
  score: 1,
  accepted: true,
  signals: [
    {
      field: "isbn",
      score: 1,
      weight: 1,
      query: "9780441013593",
      candidate: "9780441013593",
    },
  ],
  metadata: { titles: [{ value: "Dune" }] },
  id: "zyTCAlFPjgYC",
}

const rejectedMatch: MetadataMatch = {
  ...titleMatch,
  score: 0.2,
  accepted: false,
}

const fetchedWith = (
  matches: MetadataMatch[],
  failedProviders: FetchedMetadata["failedProviders"] = [],
): FetchedMetadata => ({
  version: FETCHED_METADATA_VERSION,
  matches,
  sources: {},
  failedProviders,
})

const previousLegacyEntry: LegacyGoogleBookApiMetadata = {
  type: "googleBookApi",
  title: "Dune",
}

const previousCatalogEntry: CatalogMetadata = {
  type: "catalog",
  version: FETCHED_METADATA_VERSION,
  checkedAt: "2026-11-10T10:00:00.000Z",
  ...isbnMatch,
}

beforeEach(function stopTheClock() {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) })
})

afterEach(function restoreTheClock() {
  vi.useRealTimers()
})

describe("nextCatalogEntry", () => {
  it("stores the first accepted match with the version it was fetched in", () => {
    expect(
      nextCatalogEntry(
        fetchedWith([rejectedMatch, titleMatch]),
        previousLegacyEntry,
      ),
    ).toEqual({
      type: "catalog",
      version: FETCHED_METADATA_VERSION,
      checkedAt: NOW,
      ...titleMatch,
    })
  })

  it("dates the entry again when the catalogs answer with the same match", () => {
    expect(
      nextCatalogEntry(fetchedWith([isbnMatch]), previousCatalogEntry),
    ).toEqual({ ...previousCatalogEntry, checkedAt: NOW })
  })

  it("leaves out the provider's raw record", () => {
    expect(
      nextCatalogEntry(
        fetchedWith([{ ...titleMatch, raw: { kind: "books#volume" } }]),
        undefined,
      ),
    ).not.toHaveProperty("raw")
  })

  it("stores no entry when every catalog answered and none matched", () => {
    expect(
      nextCatalogEntry(fetchedWith([rejectedMatch]), previousLegacyEntry),
    ).toBeUndefined()
  })

  it("keeps the previous entry when a catalog failed and none matched", () => {
    expect(
      nextCatalogEntry(
        fetchedWith([rejectedMatch], [{ id: "googleBooks", status: 429 }]),
        previousLegacyEntry,
      ),
    ).toBe(previousLegacyEntry)
  })

  it("keeps the previous entry over an unconfirmed match while a catalog fails", () => {
    expect(
      nextCatalogEntry(
        fetchedWith([titleMatch], [{ id: "googleBooks", status: 503 }]),
        previousCatalogEntry,
      ),
    ).toBe(previousCatalogEntry)
  })

  it("replaces the previous entry with an identity-confirmed match while a catalog fails", () => {
    expect(
      nextCatalogEntry(
        fetchedWith([isbnMatch], [{ id: "openLibrary" }]),
        previousLegacyEntry,
      ),
    ).toEqual({
      type: "catalog",
      version: FETCHED_METADATA_VERSION,
      checkedAt: NOW,
      ...isbnMatch,
    })
  })

  it.each([401, 403])(
    "stores no entry when a catalog refused with %i and none matched",
    (status) => {
      expect(
        nextCatalogEntry(
          fetchedWith([rejectedMatch], [{ id: "googleBooks", status }]),
          previousLegacyEntry,
        ),
      ).toBeUndefined()
    },
  )

  it("replaces the previous entry with an unconfirmed match when a catalog refused", () => {
    expect(
      nextCatalogEntry(
        fetchedWith([titleMatch], [{ id: "googleBooks", status: 403 }]),
        previousCatalogEntry,
      ),
    ).toEqual({
      type: "catalog",
      version: FETCHED_METADATA_VERSION,
      checkedAt: NOW,
      ...titleMatch,
    })
  })

  it("stores an unconfirmed match while a catalog fails when there was no entry", () => {
    expect(
      nextCatalogEntry(
        fetchedWith([titleMatch], [{ id: "googleBooks", status: 503 }]),
        undefined,
      ),
    ).toEqual({
      type: "catalog",
      version: FETCHED_METADATA_VERSION,
      checkedAt: NOW,
      ...titleMatch,
    })
  })
})
