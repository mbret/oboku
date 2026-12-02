import type { CollectionDocType } from "@oboku/shared"

type CollectionsQuery = {
  selector: {
    rx_model: string
    librarySyncIds?: { $elemMatch: { $eq: string } }
  }
}

export const collectionNamed = (
  _id: string,
  collection: Partial<CollectionDocType> = {},
): CollectionDocType => ({
  _id,
  _rev: "1-a",
  rxdbMeta: { lwt: 0 },
  rx_model: "obokucollection",
  books: [],
  modifiedAt: null,
  createdAt: "2026-11-01T10:00:00.000Z",
  ...collection,
})

/**
 * A user database that holds `collections` in memory. Its `find` reads the
 * `rx_model` of the selector, and the library sync of a
 * `librarySyncIds: { $elemMatch: { $eq } }` selector.
 */
export const createCollectionsDb = (collections: CollectionDocType[]) => {
  const docsById = new Map<string, CollectionDocType>(
    collections.map((collection) => [collection._id, collection]),
  )

  const db = {
    find: async function findCollections(query: CollectionsQuery) {
      const listedLibrarySyncId = query.selector.librarySyncIds?.$elemMatch?.$eq
      const docs = [...docsById.values()].filter(function matchesSelector(doc) {
        const isListingLibrarySync =
          listedLibrarySyncId === undefined ||
          !!doc.librarySyncIds?.includes(listedLibrarySyncId)

        return doc.rx_model === query.selector.rx_model && isListingLibrarySync
      })

      return { docs: structuredClone(docs), bookmark: "last-page" }
    },
    get: async function readCollection(id: string) {
      const doc = docsById.get(id)

      if (!doc) throw new Error(`No document ${id}`)

      return structuredClone(doc)
    },
    insert: async function writeCollection(doc: CollectionDocType) {
      const _id = doc._id ?? `created-${docsById.size}`

      docsById.set(_id, structuredClone({ ...doc, _id }))

      return { ok: true, id: _id, rev: "2-a" }
    },
  }

  return { db, docsById }
}
