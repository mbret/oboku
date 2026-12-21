import type createNano from "nano"
import { describe, expect, it } from "vitest"
import { isShelfProtected } from "./isShelfProtected.js"

type StoredBook = { _id: string; collections: string[]; tags: string[] }

/** Reads the two selectors that `isShelfProtected` sends, as CouchDB does. */
const createDb = (books: StoredBook[]) =>
  // The function under test calls no other member of nano's document scope.
  ({
    find: async function findTagsOrBooks({
      selector,
    }: {
      selector:
        | { rx_model: "tag"; isProtected: true }
        | {
            rx_model: "book"
            collections: { $elemMatch: { $eq: string } }
            tags: { $in: string[] }
          }
    }) {
      if (selector.rx_model === "tag") {
        return { docs: [{ _id: "private", rx_model: "tag" }] }
      }

      const { collections, tags } = selector

      return {
        docs: books
          .filter(
            (book) =>
              book.collections.includes(collections.$elemMatch.$eq) &&
              book.tags.some((tagId) => tags.$in.includes(tagId)),
          )
          .map(({ _id }) => ({ _id, rx_model: "book" })),
      }
    },
  }) as unknown as createNano.DocumentScope<unknown>

describe("isShelfProtected", () => {
  it("is true when a book on the shelf carries a protected tag", async () => {
    const db = createDb([
      { _id: "dune", collections: ["comics"], tags: [] },
      { _id: "emma", collections: ["classics", "comics"], tags: ["private"] },
    ])

    await expect(isShelfProtected(db, "comics")).resolves.toBe(true)
  })

  it("is false when only a book on another shelf carries a protected tag", async () => {
    const db = createDb([
      { _id: "dune", collections: ["comics"], tags: ["read"] },
      { _id: "emma", collections: ["classics"], tags: ["private"] },
    ])

    await expect(isShelfProtected(db, "comics")).resolves.toBe(false)
  })
})
