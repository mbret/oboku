import { describe, expect, it } from "vitest"
import { createStoredEntryFinder } from "./createStoredEntryFinder"

const toLowerCase = (key: string) => key.toLowerCase()

describe("createStoredEntryFinder", () => {
  it("finds an entry by the exact key of its item first", () => {
    const find = createStoredEntryFinder({
      entries: ["/Books"],
      toKey: (entry) => entry,
      itemKeys: ["/Books", "/books"],
      toLooseKey: toLowerCase,
    })

    expect(find("/Books")).toBe("/Books")
    expect(find("/books")).toBeUndefined()
  })

  it("finds an entry that matches no item exactly by its loose key", () => {
    const find = createStoredEntryFinder({
      entries: ["/Books/Sci-Fi"],
      toKey: (entry) => entry,
      itemKeys: ["/Books/sci-fi"],
      toLooseKey: toLowerCase,
    })

    expect(find("/Books/sci-fi")).toBe("/Books/Sci-Fi")
  })
})
