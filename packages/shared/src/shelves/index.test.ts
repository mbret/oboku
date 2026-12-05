import { expect, it } from "vitest"
import { getShelfCoverKey } from "./index"

it("keeps the stored collection- prefix in a shelf's cover key", () => {
  expect(getShelfCoverKey("6162", "shelf-1")).toBe("collection-6162-shelf-1")
})
