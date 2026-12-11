import { describe, expect, it } from "vitest"
import type { StoredDirectives } from "../db/docTypes"
import { upsertDirectivesByTarget } from "./upsertDirectivesByTarget"

const at = (fileId: string, directives: string[]): StoredDirectives => ({
  target: { fileId },
  directives,
})

describe("upsertDirectivesByTarget", () => {
  it("replaces the entries of the given targets, adds the new ones and keeps the others", () => {
    expect(
      upsertDirectivesByTarget(
        [at("kept", ["ignore"]), at("replaced", ["ignore"])],
        [at("replaced", ["not-shelf"]), at("added", ["shelf"])],
      ),
    ).toEqual([
      at("kept", ["ignore"]),
      at("replaced", ["not-shelf"]),
      at("added", ["shelf"]),
    ])
  })
})
