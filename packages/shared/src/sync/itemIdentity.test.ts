import { describe, expect, it } from "vitest"
import { toItemIdentity, toItemIdentityKey } from "./itemIdentity"

describe("toItemIdentity", () => {
  it("keeps only the fields that identify the item", () => {
    expect(
      toItemIdentity("webdav", {
        connectorId: "nas",
        filePath: "/Books",
        etag: "etag",
      }),
    ).toEqual({ connectorId: "nas", filePath: "/Books" })
  })
})

describe("toItemIdentityKey", () => {
  it("gives the same key to the same fields in any order", () => {
    expect(toItemIdentityKey({ connectorId: "nas", filePath: "/Books" })).toBe(
      toItemIdentityKey({ filePath: "/Books", connectorId: "nas" }),
    )
  })
})
