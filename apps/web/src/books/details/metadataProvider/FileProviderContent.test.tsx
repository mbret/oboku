import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import type { ReactElement } from "react"
import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"
import { activateLocale } from "../../../i18n/activateLocale"
import { FileProviderContent } from "./FileProviderContent"

function getRowWithText(text: string) {
  const row = screen.getByText(text).closest("li")

  if (!row) throw new Error(`No row shows ${text}`)

  return within(row)
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

afterEach(cleanup)

function renderInEnglish(ui: ReactElement) {
  return render(<I18nProvider i18n={i18n}>{ui}</I18nProvider>)
}

describe("FileProviderContent, the identifiers of the file", () => {
  it("shows one row per identifier, labelled with its scheme", () => {
    renderInEnglish(
      <FileProviderContent
        entry={{
          type: "file",
          version: 5,
          metadata: {
            identifiers: [
              { scheme: "ISBN", value: "9780765311788", unique: true },
              { scheme: "GTIN", value: "9780765311788" },
              { scheme: "DOI", value: "10.1000/182" },
              { scheme: "calibre", value: "3b7cbe2b-calibre" },
            ],
          },
        }}
      />,
    )

    expect(screen.getAllByText("9780765311788")).toHaveLength(2)
    expect(getRowWithText("ISBN").getByText("9780765311788")).toBeTruthy()
    expect(
      getRowWithText("GTIN / barcode").getByText("9780765311788"),
    ).toBeTruthy()
    expect(getRowWithText("10.1000/182").getByText("DOI")).toBeTruthy()
    expect(getRowWithText("3b7cbe2b-calibre").getByText("calibre")).toBeTruthy()
  })

  it("shows the ISBN and the Google Books id of an entry stored before it kept every identifier", () => {
    renderInEnglish(
      <FileProviderContent
        entry={{
          type: "file",
          isbn: "9780765311788",
          googleVolumeId: "zyTCAlFPjgYC",
        }}
      />,
    )

    expect(getRowWithText("9780765311788").getByText("ISBN")).toBeTruthy()
    expect(
      getRowWithText("zyTCAlFPjgYC").getByText("Google Books id"),
    ).toBeTruthy()
  })
})

describe("FileProviderContent, the series of the file", () => {
  it.each([
    { position: 1, positionLabel: "1.0", shownSeries: "Berserk #1" },
    { position: undefined, positionLabel: "II", shownSeries: "Berserk #II" },
    { position: 98.1, positionLabel: "98.10", shownSeries: "Berserk #98.10" },
    { position: 3, positionLabel: undefined, shownSeries: "Berserk #3" },
  ])(
    "shows $shownSeries for position $position written as $positionLabel",
    ({ position, positionLabel, shownSeries }) => {
      renderInEnglish(
        <FileProviderContent
          entry={{
            type: "file",
            version: 5,
            metadata: {
              belongsTo: {
                series: [{ name: "Berserk", position, positionLabel }],
              },
            },
          }}
        />,
      )

      expect(getRowWithText("Series").getByText(shownSeries)).toBeTruthy()
    },
  )
})
