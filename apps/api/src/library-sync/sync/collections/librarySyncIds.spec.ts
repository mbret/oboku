import { describe, expect, it, vi } from "vitest"
import type { Context } from "../types.js"
import { removeLibrarySyncFromUnsyncedCollections } from "./librarySyncIds.js"

describe("removeLibrarySyncFromUnsyncedCollections", () => {
  it("skips a collection that is removed after the query found it", async () => {
    const insert = vi.fn()
    const db = {
      find: async function findRemovedCollection() {
        return { docs: [{ _id: "removed-collection" }], bookmark: "last-page" }
      },
      get: async function readRemovedCollection() {
        throw Object.assign(new Error("not_found"), { statusCode: 404 })
      },
      insert,
    }

    await removeLibrarySyncFromUnsyncedCollections(
      // The step reads only the database and the library sync id.
      { db, dataSourceId: "library-sync" } as unknown as Context,
      new Set(),
    )

    expect(insert).not.toHaveBeenCalled()
  })
})
