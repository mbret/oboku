import { describe, expect, it, vi } from "vitest"
import type { Context } from "../types.js"
import { removeLibrarySyncFromUnsyncedShelves } from "./librarySyncIds.js"
import { couchAnswered } from "../../../couch/couchRequestError.fixture.js"

describe("removeLibrarySyncFromUnsyncedShelves", () => {
  it("skips a shelf that is removed after the query found it", async () => {
    const insert = vi.fn()
    const db = {
      find: async function findRemovedShelf() {
        return { docs: [{ _id: "removed-shelf" }], bookmark: "last-page" }
      },
      get: async function readRemovedShelf() {
        throw couchAnswered(404)
      },
      insert,
    }

    await removeLibrarySyncFromUnsyncedShelves(
      // The step reads only the database and the library sync id.
      { db, dataSourceId: "library-sync" } as unknown as Context,
      new Set(),
    )

    expect(insert).not.toHaveBeenCalled()
  })
})
