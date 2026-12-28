import { i18n } from "@lingui/core"
import { beforeAll, describe, expect, it } from "vitest"
import { activateLocale } from "../../../i18n/activateLocale"
import { formatBookMetadataDate } from "./formatters"

beforeAll(function activateFrench() {
  return activateLocale("fr")
})

describe("formatBookMetadataDate", () => {
  it("shows the parts of the date that the metadata has, in the app's language", () => {
    expect(formatBookMetadataDate({ year: 2024, month: 3, day: 9 }, i18n)).toBe(
      "9 mars 2024",
    )
    expect(formatBookMetadataDate({ year: 2024, month: 3 }, i18n)).toBe(
      "mars 2024",
    )
    expect(formatBookMetadataDate({ year: 2024 }, i18n)).toBe("2024")
  })
})
