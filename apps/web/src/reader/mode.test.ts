import { describe, expect, it } from "vitest"
import {
  getOpensAtBookmark,
  getReaderIncognitoRoute,
  getReaderPreviewRoute,
  getUsesReadingData,
} from "./mode"

const getSearchParams = (route: string) =>
  new URL(route, window.location.origin).searchParams

describe("reader mode", () => {
  it.each([
    {
      name: "a reading session, whose route sets no mode, uses reading data and opens at the bookmark",
      route: "/reader/book-1",
      usesReadingData: true,
      opensAtBookmark: true,
    },
    {
      name: "preview uses no reading data and opens at the start",
      route: getReaderPreviewRoute("book-1"),
      usesReadingData: false,
      opensAtBookmark: false,
    },
    {
      name: "incognito uses no reading data but opens at the bookmark",
      route: getReaderIncognitoRoute("book-1"),
      usesReadingData: false,
      opensAtBookmark: true,
    },
  ])("$name", ({ route, usesReadingData, opensAtBookmark }) => {
    const searchParams = getSearchParams(route)

    expect(getUsesReadingData(searchParams)).toBe(usesReadingData)
    expect(getOpensAtBookmark(searchParams)).toBe(opensAtBookmark)
  })
})
