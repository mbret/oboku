import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import type { BookMetadata } from "@oboku/shared"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { activateLocale } from "../../i18n/activateLocale"
import { MetadataPane } from "./MetadataPane"

const { useBook } = vi.hoisted(() => ({ useBook: vi.fn() }))

vi.mock("../states", () => ({ useBook }))
vi.mock("./TagsRow", () => ({
  TagsRow: function TagsRow() {
    return null
  },
}))

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

afterEach(cleanup)

const renderPaneForBookWith = (metadata: BookMetadata[]) => {
  useBook.mockReturnValue({ data: { _id: "book-1", metadata } })

  render(
    <I18nProvider i18n={i18n}>
      <MetadataPane bookId="book-1" />
    </I18nProvider>,
  )
}

const getFileSizeRow = () =>
  screen
    .getAllByRole("listitem")
    .find((item) => item.textContent?.startsWith("File size"))

describe("MetadataPane, the file size row", () => {
  it("shows the size the storage provider reports for the link", () => {
    renderPaneForBookWith([
      { type: "link", title: "Mistborn.epub", size: "95000000" },
    ])

    expect(getFileSizeRow()?.textContent).toBe("File size95.0 MB")
  })

  it("shows unknown when no source reports a size", () => {
    renderPaneForBookWith([{ type: "link", title: "Mistborn.epub" }])

    expect(getFileSizeRow()?.textContent).toBe("File sizeunknown")
  })
})

describe("MetadataPane, the series row", () => {
  const getSeriesChips = () => {
    const seriesLabel = screen.queryByText("Series")

    return seriesLabel
      ? Array.from(
          seriesLabel.parentElement?.nextElementSibling?.children ?? [],
        ).map((chip) => chip.textContent)
      : undefined
  }

  it("shows each series the file states, with the book's position in it", () => {
    renderPaneForBookWith([
      {
        type: "file",
        version: 5,
        metadata: {
          titles: [{ value: "Berserk 3" }],
          belongsTo: {
            series: [
              { name: "Berserk", position: 3 },
              { name: "Dark fantasy classics" },
            ],
          },
        },
      },
    ])

    expect(getSeriesChips()).toEqual(["Berserk #3", "Dark fantasy classics"])
  })

  it("names a series a catalog identifies without a name as an unnamed series", () => {
    renderPaneForBookWith([
      {
        type: "catalog",
        version: 1,
        providerId: "googleBooks",
        score: 1,
        accepted: true,
        signals: [],
        metadata: {
          titles: [{ value: "Berserk Volume 3" }],
          belongsTo: {
            series: [
              {
                identifiers: [
                  { scheme: "GoogleBooks", value: "X6qZGgAAABDHsM" },
                ],
                position: 3,
              },
            ],
          },
        },
      },
    ])

    expect(getSeriesChips()).toEqual(["Unnamed series #3"])
  })

  it("shows no series row when the book states no series it can be grouped by", () => {
    renderPaneForBookWith([
      {
        type: "file",
        version: 5,
        metadata: { belongsTo: { series: [{ position: 3 }] } },
      },
    ])

    expect(getSeriesChips()).toBeUndefined()
  })
})
