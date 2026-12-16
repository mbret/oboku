import { describe, expect, it } from "vitest"
import { shelfPassesNotInterestedFilter } from "./useShelves"

describe("shelfPassesNotInterestedFilter", () => {
  describe(`when isNotInterested is "only"`, () => {
    it("keeps a shelf containing at least one not interested book", () => {
      expect(
        shelfPassesNotInterestedFilter({
          shelfBooks: ["book-1", "book-2"],
          isNotInterested: "only",
          notInterestedBookIds: new Set(["book-2"]),
        }),
      ).toBe(true)
    })

    it("filters out a shelf containing no not interested book", () => {
      expect(
        shelfPassesNotInterestedFilter({
          shelfBooks: ["book-1", "book-2"],
          isNotInterested: "only",
          notInterestedBookIds: new Set(["book-3"]),
        }),
      ).toBe(false)
    })

    it("filters out a shelf when there is no not interested book at all", () => {
      expect(
        shelfPassesNotInterestedFilter({
          shelfBooks: ["book-1", "book-2"],
          isNotInterested: "only",
          notInterestedBookIds: new Set([]),
        }),
      ).toBe(false)
    })

    it("filters out an empty shelf", () => {
      expect(
        shelfPassesNotInterestedFilter({
          shelfBooks: [],
          isNotInterested: "only",
          notInterestedBookIds: new Set(["book-1"]),
        }),
      ).toBe(false)
    })
  })

  describe(`when isNotInterested is "none"`, () => {
    it("filters out a shelf containing only not interested books", () => {
      expect(
        shelfPassesNotInterestedFilter({
          shelfBooks: ["book-1", "book-2"],
          isNotInterested: "none",
          notInterestedBookIds: new Set(["book-1", "book-2"]),
        }),
      ).toBe(false)
    })

    it("keeps a shelf containing at least one interesting book", () => {
      expect(
        shelfPassesNotInterestedFilter({
          shelfBooks: ["book-1", "book-2"],
          isNotInterested: "none",
          notInterestedBookIds: new Set(["book-2"]),
        }),
      ).toBe(true)
    })

    it("keeps an empty shelf", () => {
      expect(
        shelfPassesNotInterestedFilter({
          shelfBooks: [],
          isNotInterested: "none",
          notInterestedBookIds: new Set(["book-1"]),
        }),
      ).toBe(true)
    })
  })

  describe(`when isNotInterested is "with" or undefined`, () => {
    it("keeps every shelf", () => {
      expect(
        shelfPassesNotInterestedFilter({
          shelfBooks: ["book-1"],
          isNotInterested: "with",
          notInterestedBookIds: new Set(["book-1"]),
        }),
      ).toBe(true)

      expect(
        shelfPassesNotInterestedFilter({
          shelfBooks: ["book-1"],
          isNotInterested: undefined,
          notInterestedBookIds: new Set(["book-1"]),
        }),
      ).toBe(true)
    })
  })
})
