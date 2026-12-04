import {
  type CollectionDocType,
  type LinkDocType,
  type SourceType,
  waitForAll,
} from "@oboku/shared"
import type createNano from "nano"
import { find } from "../../couch/dbHelpers.js"
import { isRecord } from "../../http/isRecord.js"
import type { SyncItemIdentity } from "../../plugins/types.js"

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

/** The fields of a book file that the sync reads. */
export type StoredLink = Pick<LinkDocType, (typeof storedLinkFields)[number]>

/** The fields of a collection that the sync reads. */
export type StoredCollection = Pick<
  CollectionDocType,
  (typeof storedCollectionFields)[number]
>

/** A book file that matches a sync item, with whether the library sync's credentials reach it. */
export type LinkCandidate = StoredLink & {
  isUsingSameSourceCredentials: boolean
}

/** A collection that matches a sync item, with whether the library sync's credentials reach it. */
export type CollectionCandidate = StoredCollection & {
  isUsingSameSourceCredentials: boolean
}

/** A stored resource's source type and link data, wherever its document keeps them. */
type ResourceIdentity = { type: unknown; data: unknown }

/** Mango's `$eq` compares strings with ICU collation, which equates canonically equivalent strings. */
const toComparableValue = (value: unknown) =>
  typeof value === "string" ? value.normalize("NFC") : value

const toDefinedFields = (data: Record<string, unknown>) =>
  Object.keys(data)
    .filter((field) => data[field] !== undefined)
    .toSorted()

/**
 * The key under which a resource answers the identities that set `fields`,
 * or `undefined` when no such identity selects it. It follows the Mango
 * selector `{ type, data }` that each lookup used to send:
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
  if (type === undefined || !isRecord(data)) return undefined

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

/** One lookup table per set of identity fields that a lookup used. */
type FieldsIndex = { fields: ReadonlyArray<string>; idsByKey: IdsByKey }

/**
 * The resources of a sync, found by identity in memory. `set` and `delete`
 * keep it in step with the writes of the run, so a later item finds what an
 * earlier item created or changed.
 */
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
    /** In the order of their ids, the order Mango returns them in. */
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
    delete: function deleteResource(id: string) {
      const previous = resourcesById.get(id)

      if (!previous) return

      removeFromFieldsIndexes(previous)
      resourcesById.delete(id)
    },
  }
}

/**
 * Reads the book files and collections of the library sync's source once, so
 * each item of the sync finds its candidates in memory.
 *
 * - Read it after the moved book files are pointed at their new files.
 * - A write of the run that creates a book file or a collection, or gives a
 *   book file another book, goes through `setLink` or `setCollection`, so a
 *   later item finds it.
 * - A device's write during the run is not in it. Before the sync uses a
 *   candidate, it checks that CouchDB still holds it as live.
 * - A book file keeps the `data` read here: `updateLinkData` checks the
 *   stored copy before it writes.
 * - A collection's `books` lacks the joins that `bookLists` writes during the
 *   run. A book then joins again, and the write drops the duplicate.
 */
export const readCandidates = async ({
  db,
  sourceType,
}: {
  db: Pick<createNano.DocumentScope<unknown>, "find">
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
  const links = createResourceIndex(storedLinks, function toLinkIdentity(link) {
    return { type: link.type, data: link.data }
  })
  const collections = createResourceIndex(
    storedCollections,
    function toCollectionIdentity(collection) {
      return { type: collection.linkType, data: collection.linkData }
    },
  )

  return {
    findLinks: function findLinks(
      identity: SyncItemIdentity | undefined,
    ): LinkCandidate[] {
      if (!identity) return []

      const { isUsingSameSourceCredentials } = identity

      return links
        .find(identity)
        .map((link) => ({ ...link, isUsingSameSourceCredentials }))
    },
    findCollections: function findCollections(
      identity: SyncItemIdentity | undefined,
    ): CollectionCandidate[] {
      if (!identity) return []

      const { isUsingSameSourceCredentials } = identity

      return collections
        .find(identity)
        .map((collection) => ({ ...collection, isUsingSameSourceCredentials }))
    },
    setLink: function setLink(link: StoredLink) {
      links.set(link)
    },
    /** `undefined` when the collection is gone. */
    setCollection: function setCollection(
      collectionId: string,
      collection: StoredCollection | undefined,
    ) {
      if (collection) collections.set(collection)
      else collections.delete(collectionId)
    },
  }
}

export type SyncCandidates = Awaited<ReturnType<typeof readCandidates>>
