import { describe, expect, it } from "vitest"
import { toTopMostItems } from "./toTopMostItems"

type Item = { name: string; path?: string }

const toPath = (item: Item) => item.path

describe("toTopMostItems", () => {
  it("leaves out an item inside another item", () => {
    const books = { name: "Books", path: "/mydrive/Books" }
    const sciFi = { name: "Sci-Fi", path: "/mydrive/Books/Sci-Fi" }

    expect(toTopMostItems([sciFi, books], toPath)).toEqual([books])
  })

  it("keeps an item whose path only starts like another one", () => {
    const books = { name: "Books", path: "/mydrive/Books" }
    const booksOld = { name: "Books old", path: "/mydrive/Books old" }

    expect(toTopMostItems([books, booksOld], toPath)).toEqual([books, booksOld])
  })

  it("keeps the first of two items with the same path", () => {
    const books = { name: "Books", path: "/mydrive/Books/" }
    const sameBooks = { name: "Books again", path: "/mydrive/Books" }

    expect(toTopMostItems([books, sameBooks], toPath)).toEqual([books])
  })

  it("keeps an item without a path, or with an empty one", () => {
    const missing = { name: "Missing" }
    const empty = { name: "Empty", path: "" }
    const books = { name: "Books", path: "/mydrive/Books" }

    expect(toTopMostItems([missing, empty, books], toPath)).toEqual([
      missing,
      empty,
      books,
    ])
  })

  it("puts every item inside the root", () => {
    const root = { name: "Root", path: "/" }
    const books = { name: "Books", path: "/Books" }

    expect(toTopMostItems([books, root], toPath)).toEqual([root])
  })
})
