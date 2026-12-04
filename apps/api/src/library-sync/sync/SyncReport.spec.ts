import { ObokuErrorCode } from "@oboku/shared"
import { describe, expect, it } from "vitest"
import { SyncReport } from "./SyncReport.js"

describe("SyncReport", () => {
  it("prepares a successful report without an error code", () => {
    const report = new SyncReport("data-source-1", "reader@example.com")

    expect(report.prepare()).toMatchObject({
      state: "success",
      error_code: null,
    })
  })

  it("prepares a failed report with the error code of the failure", () => {
    const report = new SyncReport("data-source-1", "reader@example.com")

    report.fail(ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED)

    expect(report.prepare()).toMatchObject({
      state: "error",
      error_code: ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED,
    })
  })

  it("lists each entry and each linked item once, in the order first recorded", () => {
    const report = new SyncReport("data-source-1", "reader@example.com")
    const classic = { _id: "tag-classic", name: "classic" }
    const scifi = { _id: "tag-scifi", name: "sci-fi" }

    report.addBook("book-dune", "Dune.epub")
    report.addTag(classic)
    report.addOrUpdateTagsToBook({
      book: { _id: "book-dune" },
      tags: [classic, scifi],
    })
    report.addOrUpdateTagsToBook({
      book: { _id: "book-dune" },
      tags: [classic],
    })
    report.addOrUpdateBookToTag({ tag: classic, book: { _id: "book-dune" } })
    report.addOrUpdateBookToTag({ tag: classic, book: { _id: "book-dune" } })

    expect(report.prepare().report).toEqual([
      {
        id: "book-dune",
        rx_model: "book",
        label: "Dune.epub",
        added: true,
        linkedTo: [
          { id: "tag-classic", label: "classic", rx_model: "tag" },
          { id: "tag-scifi", label: "sci-fi", rx_model: "tag" },
        ],
      },
      {
        id: "tag-classic",
        rx_model: "tag",
        label: "classic",
        added: true,
        linkedTo: [{ id: "book-dune", label: "Dune.epub", rx_model: "book" }],
      },
    ])
  })

  it("gives an empty linkedTo to an entry linked to no item", () => {
    const report = new SyncReport("data-source-1", "reader@example.com")

    report.addCollectionsToBook({ book: { _id: "book-dune" }, collections: [] })

    expect(report.prepare().report).toEqual([
      { id: "book-dune", rx_model: "book", label: "book-dune", linkedTo: [] },
    ])
  })

  it("labels a linked book with the name the sync recorded for it", () => {
    const report = new SyncReport("data-source-1", "reader@example.com")

    report.upsertReference("book-dune", "Dune.epub")
    report.addOrUpdateBookToTag({
      tag: { _id: "tag-classic", name: "classic" },
      book: { _id: "book-dune" },
    })

    expect(report.prepare().report).toEqual([
      expect.objectContaining({
        id: "tag-classic",
        linkedTo: [{ id: "book-dune", label: "Dune.epub", rx_model: "book" }],
      }),
    ])
  })
})
