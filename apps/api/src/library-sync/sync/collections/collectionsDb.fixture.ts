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

export const createCollectionsDb = (
  collections: CollectionDocType[],
  {
    beforeWrite,
    deletedIds = [],
  }: {
    beforeWrite?: (doc: CollectionDocType) => Promise<void>
    deletedIds?: ReadonlyArray<string>
  } = {},
) => {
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
    fetchRevs: async function readCollectionRevisions({
      keys,
    }: {
      keys: string[]
    }) {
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
    get: async function readCollection(id: string) {
      const doc = docsById.get(id)

      if (!doc) {
        throw Object.assign(new Error("not_found"), { statusCode: 404 })
      }

      return structuredClone(doc)
    },
    insert: async function writeCollection(doc: CollectionDocType) {
      await beforeWrite?.(doc)

      const _id = doc._id ?? `created-${docsById.size}`

      docsById.set(_id, structuredClone({ ...doc, _id }))

      return { ok: true, id: _id, rev: "2-a" }
    },
  }

  return { db, docsById }
}
