import { i18n } from "@lingui/core"
import { describe, expect, it } from "vitest"
import type { SupportedLocale } from "../../i18n/supportedLocales"
import { activateLocale } from "../../i18n/activateLocale"
import { formatReportDuration } from "./helpers"

const START = new Date(2026, 11, 21, 19, 0, 0)

const formatDurationOf = async (seconds: number, locale: SupportedLocale) => {
  await activateLocale(locale)

  const end = new Date(START.getTime() + seconds * 1000)

  return formatReportDuration(START, end, i18n)
}

describe("formatReportDuration", () => {
  it("formats a duration in the app language", async () => {
    expect(await formatDurationOf(95, "en")).toBe("1 min, 35 sec")
    expect(await formatDurationOf(95, "fr")).toMatch(/^1\smin et 35\ss$/)
  })

  it("shows zero seconds for a sync shorter than half a second", async () => {
    expect(await formatDurationOf(0.4, "en")).toBe("0 sec")
    expect(await formatDurationOf(0.4, "fr")).toMatch(/^0\ss$/)
  })
})
