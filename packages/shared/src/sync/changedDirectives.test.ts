import { describe, expect, it } from "vitest"
import type { StoredDirectives } from "../db/docTypes"
import { withChangedDirectives } from "./changedDirectives"

const at = (fileId: string, directives: string[]): StoredDirectives => ({
  target: { fileId },
  directives,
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
