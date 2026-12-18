import { describe, expect, it } from "vitest"
import { getSeriesKey } from "./series"

describe("getSeriesKey", () => {
  it("keys a series Google Books identifies by its id, whatever its name", () => {
    expect(
      getSeriesKey({
        name: "Berserk",
        identifiers: [{ scheme: "GoogleBooks", value: "X6qZGgAAABDHsM" }],
        position: 3,
      }),
    ).toBe("googlebooks:X6qZGgAAABDHsM")
  })

  it("gives one key to names that differ by case, accents, punctuation or spaces", () => {
    const keys = ["Spider-Man", "spider man", "Spiderman", "SPÏDER–MAN!"].map(
      (name) => getSeriesKey({ name }),
    )

    expect(new Set(keys)).toEqual(new Set(["name:spiderman"]))
  })

  it("gives different names different keys", () => {
    expect(getSeriesKey({ name: "Berserk" })).not.toBe(
      getSeriesKey({ name: "Berserk Deluxe Edition" }),
    )
  })

  it("keys no series for an entry that states neither an id nor a name", () => {
    expect(getSeriesKey({ position: 3 })).toBeUndefined()
    expect(getSeriesKey({ name: " - ", position: 3 })).toBeUndefined()
  })
})
