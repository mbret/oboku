import { describe, expect, it } from "vitest"
import { toStoredDirectivesOfLegacyKoofrData } from "./legacyDirectives"

describe("toStoredDirectivesOfLegacyKoofrData", () => {
  it("stores each entry under the identity of its item, and leaves out the malformed ones", () => {
    expect(
      toStoredDirectivesOfLegacyKoofrData({
        connectorId: "koofr",
        directives: [
          { mountId: "m", path: "/Books", directives: ["not-shelf"] },
          { mountId: "m", path: "/Comics" },
          null,
        ],
      }),
    ).toEqual([
      {
        target: { connectorId: "koofr", mountId: "m", filePath: "/Books" },
        directives: ["not-shelf"],
      },
    ])
  })

  it("gives no entry without a connector or a list of directives", () => {
    const directives = [
      { mountId: "m", path: "/Books", directives: ["ignore"] },
    ]

    expect(toStoredDirectivesOfLegacyKoofrData({ directives })).toEqual([])
    expect(
      toStoredDirectivesOfLegacyKoofrData({ connectorId: "", directives }),
    ).toEqual([])
    expect(
      toStoredDirectivesOfLegacyKoofrData({
        connectorId: "koofr",
        directives: null,
      }),
    ).toEqual([])
  })
})
