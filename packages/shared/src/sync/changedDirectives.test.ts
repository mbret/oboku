import { describe, expect, it } from "vitest"
import type { StoredDirectives } from "../db/docTypes"
import { toChangedDirectives, withChangedDirectives } from "./changedDirectives"

const at = (fileId: string, directives: string[]): StoredDirectives => ({
  target: { fileId },
  directives,
})

describe("toChangedDirectives", () => {
  it("gives the entries that changed, and an empty entry for each removed one", () => {
    expect(
      toChangedDirectives(
        [
          at("kept", ["ignore"]),
          at("edited", ["ignore"]),
          at("removed", ["not-shelf"]),
        ],
        [
          at("kept", ["ignore"]),
          at("edited", ["not-shelf"]),
          at("added", ["shelf"]),
        ],
      ),
    ).toEqual([
      at("edited", ["not-shelf"]),
      at("added", ["shelf"]),
      at("removed", []),
    ])
  })

  it("ignores the order of the directives of an entry", () => {
    expect(
      toChangedDirectives(
        [at("books", ["ignore", "tags~manga"])],
        [at("books", ["tags~manga", "ignore"])],
      ),
    ).toEqual([])
  })
})

describe("withChangedDirectives", () => {
  it("replaces the entries of the changed items, removes the emptied ones and keeps the others", () => {
    expect(
      withChangedDirectives(
        [
          at("kept", ["ignore"]),
          at("edited", ["ignore"]),
          at("removed", ["not-shelf"]),
        ],
        [
          at("edited", ["not-shelf"]),
          at("added", ["shelf"]),
          at("removed", []),
        ],
      ),
    ).toEqual([
      at("kept", ["ignore"]),
      at("edited", ["not-shelf"]),
      at("added", ["shelf"]),
    ])
  })
})
