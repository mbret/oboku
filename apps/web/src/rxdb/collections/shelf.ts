import type { RxCollection, RxDocument, RxJsonSchema } from "rxdb"
import {
  createMergingConflictHandler,
  mergeIds,
  mergeListBy,
  mergeRefreshStatus,
} from "../replication/createMergingConflictHandler"
import { getReplicationProperties } from "../replication/getReplicationProperties"
import type { ShelfDocType } from "@oboku/shared"
import { generateId, migrateResourceIdToData } from "./utils"

type ShelfDocument = RxDocument<ShelfDocType>

type ShelfCollectionMethods = {
  post: (
    json: Omit<ShelfDocType, "_id" | "rx_model" | "_rev" | `rxdbMeta`>,
  ) => Promise<ShelfDocument>
}

export type ShelfCollection = RxCollection<
  ShelfDocType,
  object,
  ShelfCollectionMethods
>

type DeprecatedProps = {
  name?: string
  resourceId?: string
  dataSourceId?: string
}

export const shelfSchema: RxJsonSchema<
  Omit<ShelfDocType & DeprecatedProps, `_rev` | `rxdbMeta`>
> = {
  title: "obokucollection",
  version: 3,
  type: "object",
  primaryKey: `_id`,
  properties: {
    _id: { type: `string`, maxLength: 100 },
    books: { type: "array", ref: "book", items: { type: "string" } },
    resourceId: { type: ["string", "null"] },
    name: { type: ["string", "null"] },
    type: { type: ["string", "null"] },
    linkType: { type: "string" },
    linkData: { type: "object" },
    createdAt: { type: "string" },
    modifiedAt: { type: ["string", "null"] },
    lastMetadataUpdatedAt: { type: ["string"] },
    lastMetadataStartedAt: { type: ["string"] },
    lastMetadataUpdateError: { type: ["string", "null"] },
    metadataUpdateStatus: { type: ["string"] },
    syncAt: { type: ["string"] },
    librarySyncIds: { type: "array", items: { type: "string" } },
    dataSourceId: { type: ["string", "null"] },
    metadata: { type: ["array"] },
    metadataFetchEnabled: { type: ["boolean", "null"] },
    ...getReplicationProperties(`obokucollection`),
  },
}

export const shelfConflictHandler = createMergingConflictHandler<ShelfDocType>({
  fields: {
    books: mergeIds,
    librarySyncIds: mergeIds,
    metadata: mergeListBy((entry) => entry.type),
    metadataUpdateStatus: mergeRefreshStatus,
  },
})

export function migrateLinkResourceIdToLinkData(
  linkType: string | undefined,
  linkResourceId: string | undefined,
  existingLinkData: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!linkResourceId || !linkType) return existingLinkData

  return migrateResourceIdToData(linkType, linkResourceId, existingLinkData)
}

export const shelfMigrationStrategies = {
  1: (oldDoc: Record<string, unknown>) => {
    const linkType = oldDoc.linkType as string | undefined
    const linkResourceId = oldDoc.linkResourceId as string | undefined
    const existingLinkData = oldDoc.linkData as
      | Record<string, unknown>
      | undefined

    const newLinkData = migrateLinkResourceIdToLinkData(
      linkType,
      linkResourceId,
      existingLinkData,
    )

    const { linkResourceId: _, ...rest } = oldDoc

    return {
      ...rest,
      ...(newLinkData !== undefined && { linkData: newLinkData }),
    }
  },
  2: (oldDoc: Record<string, unknown>) => oldDoc,
  3: (oldDoc: Record<string, unknown>) => oldDoc,
}

export const shelfCollectionMethods: ShelfCollectionMethods = {
  post: async function (this: ShelfCollection, json) {
    return this.insert({ _id: generateId(), ...json } as ShelfDocType)
  },
}
