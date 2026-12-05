import {
  type CollectionDocType,
  type LinkDocType,
  type SourceType,
  waitForAll,
} from "@oboku/shared"
import type createNano from "nano"
import { find } from "../../couch/dbHelpers.js"
import { fetchDocumentStates } from "../../couch/fetchDocumentStates.js"
import { isRecord } from "../../http/isRecord.js"
import type { SyncItemIdentity } from "../../plugins/types.js"
import { findLiveLinksOfLiveBooks } from "./findLiveLinksOfLiveBooks.js"

const storedLinkFields = ["_id", "type", "book", "data"] as const

const storedCollectionFields = [
  "_id",
  "linkType",
  "linkData",
  "books",
  "syncAt",
  "createdAt",
  "librarySyncIds",
  "metadata",
] as const

/**
 * Distributive over `T`: the selector of a link is a union with one member
 * per source, which a single `{ type: SourceType }` does not match.
 */
type LinksOfSourceSelector<T extends SourceType = SourceType> =
  T extends SourceType ? { type: T } : never

export type StoredLink = Pick<LinkDocType, (typeof storedLinkFields)[number]>

export type StoredCollection = Pick<
  CollectionDocType,
  (typeof storedCollectionFields)[number]
>

export type LinkMatch = {
  link: StoredLink & { book: string }
  isUsingSameSourceCredentials: boolean
}

export type CollectionMatch = {
  collection: StoredCollection
  isUsingSameSourceCredentials: boolean
}

/** A stored resource's source type and link data, wherever its document keeps them. */
type ResourceIdentity = { type: unknown; data: unknown }

/**
 * Mango's `$eq` compares strings with ICU collation, which equates canonically
 * equivalent strings. NFC matches it on that only: ICU also ignores format
 * characters such as U+200B, and treats two orders of the same combining marks
 * as different. The identities of the sources are ids, URLs and paths, which
 * this assumes hold no such characters.
 */
const toComparableValue = (value: unknown) =>
  typeof value === "string" ? value.normalize("NFC") : value

const toDefinedFields = (data: Record<string, unknown>) =>
  Object.keys(data)
    .filter((field) => data[field] !== undefined)
    .toSorted()

/**
 * The key of a resource for the identities whose `data` defines `fields`, or
 * `undefined` when no such identity matches the resource. It matches as the
 * Mango selector `{ type, data }` does:
 * - a nested object selects on each of its fields, and the resource can hold
 *   other fields;
 * - an empty object selects only an empty object;
 * - a field the resource lacks never matches, and an array never matches a
 *   value inside it.
 *
 * The identity fields of every source hold strings, which `JSON.stringify`
 * keeps apart from numbers, `null` and objects as Mango does.
 */
const toResourceKey = (
  { type, data }: ResourceIdentity,
  fields: ReadonlyArray<string>,
) => {
  const isMatchable = type !== undefined && isRecord(data)

  if (!isMatchable) return undefined

  const resourceFields = toDefinedFields(data)
  const isEmptyIdentity = fields.length === 0

  if (isEmptyIdentity) {
    return resourceFields.length === 0 ? JSON.stringify([type]) : undefined
  }

  const holdsEveryField = fields.every((field) => data[field] !== undefined)

  if (!holdsEveryField) return undefined

  return JSON.stringify([
    toComparableValue(type),
    ...fields.map((field) => toComparableValue(data[field])),
  ])
}

type IdsByKey = Map<string, Set<string>>

type FieldsIndex = { fields: ReadonlyArray<string>; idsByKey: IdsByKey }

const createResourceIndex = <Resource extends { _id: string }>(
  resources: ReadonlyArray<Resource>,
  toResourceIdentity: (resource: Resource) => ResourceIdentity,
) => {
  const resourcesById = new Map(
    resources.map((resource) => [resource._id, resource]),
  )
  const fieldsIndexes = new Map<string, FieldsIndex>()

  const addToFieldsIndex = (
    { fields, idsByKey }: FieldsIndex,
    resource: Resource,
  ) => {
    const key = toResourceKey(toResourceIdentity(resource), fields)

    if (key === undefined) return

    idsByKey.set(key, (idsByKey.get(key) ?? new Set()).add(resource._id))
  }

  const removeFromFieldsIndexes = (resource: Resource) => {
    for (const { fields, idsByKey } of fieldsIndexes.values()) {
      const key = toResourceKey(toResourceIdentity(resource), fields)

      if (key !== undefined) idsByKey.get(key)?.delete(resource._id)
    }
  }

  const getFieldsIndex = (fields: ReadonlyArray<string>) => {
    const fieldsKey = JSON.stringify(fields)
    const existingIndex = fieldsIndexes.get(fieldsKey)

    if (existingIndex) return existingIndex

    const fieldsIndex: FieldsIndex = { fields, idsByKey: new Map() }

    for (const resource of resourcesById.values()) {
      addToFieldsIndex(fieldsIndex, resource)
    }

    fieldsIndexes.set(fieldsKey, fieldsIndex)

    return fieldsIndex
  }

  return {
    /** Sorted by id, so `findLink` and `findCollections` pick the same resource on every run. */
    find: function findResources(identity: {
      type: string
      data: Record<string, unknown>
    }) {
      const fields = toDefinedFields(identity.data)
      const key = toResourceKey(identity, fields)
      const ids =
        key === undefined ? undefined : getFieldsIndex(fields).idsByKey.get(key)

      return [...(ids ?? [])].toSorted().flatMap(function toResource(id) {
        const resource = resourcesById.get(id)

        return resource ? [resource] : []
      })
    },
    set: function setResource(resource: Resource) {
      const previous = resourcesById.get(resource._id)

      if (previous) removeFromFieldsIndexes(previous)

      resourcesById.set(resource._id, resource)

      for (const fieldsIndex of fieldsIndexes.values()) {
        addToFieldsIndex(fieldsIndex, resource)
      }
    },
  }
}

/**
 * Reads the book files and collections of the library sync's source once, so
 * each item of the sync finds its candidates in memory.
 *
 * - Call it after `relocateMovedBooks`, so a moved book file matches its new
 *   file.
 * - The run passes each book file that it creates or gives another book to
 *   `setLink`, and each collection that it syncs to `setCollection`. A later
 *   item then finds the change.
 * - A device's write during the run is not in the index. `findLink` and
 *   `findCollections` check CouchDB. They skip a deleted collection, a
 *   deleted book file and a book file of a deleted book.
 * - A book file keeps the `data` read here: `updateLinkData` checks the
 *   stored copy before it writes.
 * - A collection's `books` lacks the joins that `bookLists` writes during the
 *   run. A book then joins again, and the write drops the duplicate.
 */
export const readCandidates = async ({
  db,
  sourceType,
}: {
  db: Pick<createNano.DocumentScope<unknown>, "find" | "fetchRevs">
  sourceType: SourceType
}) => {
  const linksOfSource: LinksOfSourceSelector = { type: sourceType }
  const [storedLinks, storedCollections]: [StoredLink[], StoredCollection[]] =
    await waitForAll([
      find(db, "link", {
        selector: linksOfSource,
        fields: [...storedLinkFields],
      }),
      find(db, "obokucollection", {
        selector: { linkType: sourceType },
        fields: [...storedCollectionFields],
      }),
    ])
  const linkIndex = createResourceIndex(
    storedLinks,
    function toStoredLinkIdentity(link) {
      return { type: link.type, data: link.data }
    },
  )
  const collectionIndex = createResourceIndex(
    storedCollections,
    function toStoredCollectionIdentity(collection) {
      return { type: collection.linkType, data: collection.linkData }
    },
  )

  return {
    /** The live book file that has the identity and a live book, the first by id. */
    findLink: async function findLink(
      identity: SyncItemIdentity | undefined,
    ): Promise<LinkMatch | undefined> {
      if (!identity) return undefined

      const [link] = await findLiveLinksOfLiveBooks(
        db,
        linkIndex.find(identity),
      )

      if (!link) return undefined

      return {
        link,
        isUsingSameSourceCredentials: identity.isUsingSameSourceCredentials,
      }
    },
    /**
     * The live collection of each identity that has one, the first by id. It
     * asks CouchDB once for all of them.
     */
    findCollections: async function findCollections(
      identities: ReadonlyArray<SyncItemIdentity | undefined>,
    ): Promise<CollectionMatch[]> {
      const lookups = identities.flatMap(
        function findCollectionsOfIdentity(identity) {
          return identity
            ? [{ identity, collections: collectionIndex.find(identity) }]
            : []
        },
      )
      const { liveIds } = await fetchDocumentStates(
        db,
        lookups.flatMap(({ collections }) => collections.map(({ _id }) => _id)),
      )

      return lookups.flatMap(function toCollectionMatch({
        identity,
        collections,
      }): CollectionMatch[] {
        const collection = collections.find(({ _id }) => liveIds.has(_id))

        if (!collection) return []

        return [
          {
            collection,
            isUsingSameSourceCredentials: identity.isUsingSameSourceCredentials,
          },
        ]
      })
    },
    setLink: function setLink(link: StoredLink) {
      linkIndex.set(link)
    },
    setCollection: function setCollection(collection: StoredCollection) {
      collectionIndex.set(collection)
    },
  }
}

export type SyncCandidates = Awaited<ReturnType<typeof readCandidates>>
