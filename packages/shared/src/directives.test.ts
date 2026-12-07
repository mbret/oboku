import { describe, expect, it } from "vitest"
import { toggleNotShelfDirective } from "./directives"

describe("toggleNotShelfDirective", () => {
  it("adds not-shelf after the other directives", () => {
    expect(toggleNotShelfDirective(["ignore"])).toEqual(["ignore", "not-shelf"])
  })

  it.each([
    { stored: ["not-shelf", "ignore"] },
    { stored: ["no_collection", "ignore"] },
    { stored: ["no_collection", "ignore", "not-shelf"] },
  ])("removes every name of not-shelf from $stored", ({ stored }) => {
    expect(toggleNotShelfDirective(stored)).toEqual(["ignore"])
  })
})
