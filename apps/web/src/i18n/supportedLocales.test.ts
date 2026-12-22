import { describe, expect, it } from "vitest"
import {
  pickFormattingLocales,
  pickSupportedLocale,
  type SupportedLocale,
} from "./supportedLocales"

describe("pickSupportedLocale", () => {
  it.each([
    { languages: ["fr-CA"], expected: "fr" },
    { languages: ["de-DE", "fr-FR"], expected: "fr" },
    { languages: ["en-US", "fr-FR"], expected: "en" },
    { languages: ["de-DE"], expected: "en" },
    { languages: [], expected: "en" },
  ])("picks $expected from $languages", ({ languages, expected }) => {
    expect(pickSupportedLocale(languages)).toBe(expected)
  })
})

describe("pickFormattingLocales", () => {
  it.each<{
    locale: SupportedLocale
    languages: string[]
    expected: string[]
  }>([
    { locale: "en", languages: ["en-GB", "fr-FR"], expected: ["en-GB", "en"] },
    { locale: "fr", languages: ["fr-CA", "en-US"], expected: ["fr-CA", "fr"] },
    { locale: "fr", languages: ["en-US"], expected: ["fr"] },
    { locale: "en", languages: ["en-US", "en"], expected: ["en-US", "en"] },
    { locale: "en", languages: [], expected: ["en"] },
  ])(
    "picks $expected for $locale from $languages",
    ({ locale, languages, expected }) => {
      expect(pickFormattingLocales(locale, languages)).toEqual(expected)
    },
  )
})
