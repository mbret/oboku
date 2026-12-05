import { describe, expect, it, vi } from "vitest"
import type { LinkCandidate } from "../candidates.js"
import { findLiveLinksOfLiveBooks } from "./findLiveLinksOfLiveBooks.js"

const linkOf = (
  book: string | null,
  _id = `link-of-${book ?? "no-book"}`,
): LinkCandidate => ({
  _id,
  type: "URI",
  data: { url: "https://example.com/Dune.epub" },
  book,
  isUsingSameSourceCredentials: true,
})

const liveIds = new Set([
  "book-live",
  "link-of-book-live",
  "link-of-book-deleted",
  "link-of-book-unsynced",
])

const createUserDb = () => ({
  fetchRevs: vi.fn(async function fetchRevisions({ keys }: { keys: string[] }) {
    return {
      offset: 0,
      total_rows: keys.length,
      rows: keys.map(function toRevisionRow(key) {
        if (liveIds.has(key)) return { id: key, key, value: { rev: "1-a" } }

        return key.endsWith("deleted")
          ? { id: key, key, value: { rev: "2-b", deleted: true } }
          : { key, error: "not_found" }
      }),
    }
  }),
})

describe("findLiveLinksOfLiveBooks", () => {
  it("resolves with the link of a live book, and leaves out a link of a deleted book, of a book CouchDB has never seen, or without a book", async () => {
    const linkOfLiveBook = linkOf("book-live")

    const usableLinks = await findLiveLinksOfLiveBooks(createUserDb(), [
      linkOfLiveBook,
      linkOf("book-deleted"),
      linkOf("book-unsynced"),
      linkOf(null),
    ])

    expect(usableLinks).toEqual([linkOfLiveBook])
  })

  it("leaves out a link deleted since the sync read it", async () => {
    const usableLinks = await findLiveLinksOfLiveBooks(createUserDb(), [
      linkOf("book-live", "link-deleted"),
    ])

    expect(usableLinks).toEqual([])
  })

  it("asks CouchDB nothing when no link has a book", async () => {
    const db = createUserDb()

    const usableLinks = await findLiveLinksOfLiveBooks(db, [linkOf(null)])

    expect(usableLinks).toEqual([])
    expect(db.fetchRevs).not.toHaveBeenCalled()
  })
})
