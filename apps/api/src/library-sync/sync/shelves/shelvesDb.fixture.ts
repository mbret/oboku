import type { ShelfDocType } from "@oboku/shared"

type ShelvesQuery = {
  selector: {
    rx_model: string
    librarySyncIds?: { $elemMatch: { $eq: string } }
  }
}

export const shelfNamed = (
  _id: string,
  shelf: Partial<ShelfDocType> = {},
): ShelfDocType => ({
  _id,
  _rev: "1-a",
  rxdbMeta: { lwt: 0 },
  rx_model: "obokucollection",
  books: [],
  modifiedAt: null,
  createdAt: "2026-11-01T10:00:00.000Z",
  ...shelf,
})

export const createShelvesDb = (
  shelves: ShelfDocType[],
  {
    beforeWrite,
    deletedIds = [],
  }: {
    beforeWrite?: (doc: ShelfDocType) => Promise<void>
    deletedIds?: ReadonlyArray<string>
  } = {},
) => {
  const docsById = new Map<string, ShelfDocType>(
    shelves.map((shelf) => [shelf._id, shelf]),
  )

  const db = {
    find: async function findShelves(query: ShelvesQuery) {
      const listedLibrarySyncId = query.selector.librarySyncIds?.$elemMatch?.$eq
      const docs = [...docsById.values()].filter(function matchesSelector(doc) {
        const isListingLibrarySync =
          listedLibrarySyncId === undefined ||
          !!doc.librarySyncIds?.includes(listedLibrarySyncId)

        return doc.rx_model === query.selector.rx_model && isListingLibrarySync
      })

      return { docs: structuredClone(docs), bookmark: "last-page" }
    },
    fetchRevs: async function readShelfRevisions({ keys }: { keys: string[] }) {
      return {
        rows: keys.map(function toRevisionRow(key) {
          if (deletedIds.includes(key)) {
            return { id: key, key, value: { rev: "2-a", deleted: true } }
          }

          return docsById.has(key)
            ? { id: key, key, value: { rev: "1-a" } }
            : { key, error: "not_found" }
        }),
      }
    },
    get: async function readShelf(id: string) {
      const doc = docsById.get(id)

      if (!doc) {
        throw Object.assign(new Error("not_found"), { statusCode: 404 })
      }

      return structuredClone(doc)
    },
    insert: async function writeShelf(doc: ShelfDocType) {
      await beforeWrite?.(doc)

      const _id = doc._id ?? `created-${docsById.size}`

      docsById.set(_id, structuredClone({ ...doc, _id }))

      return { ok: true, id: _id, rev: "2-a" }
    },
  }

  return { db, docsById }
}
