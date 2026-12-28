import type {
  RxDocument,
  RxJsonSchema,
  RxCollection,
  MigrationStrategies,
} from "rxdb"
import { type LibrarySyncDocType, toItemIdentityKey } from "@oboku/shared"
import {
  createMergingConflictHandler,
  mergeIds,
  mergeListBy,
} from "../replication/createMergingConflictHandler"
import { getReplicationProperties } from "../replication/getReplicationProperties"
import { generateId } from "./utils"

type LibrarySyncDocument = RxDocument<LibrarySyncDocType>

type LibrarySyncCollectionMethods = {
  post: (
    json: Omit<LibrarySyncDocType, "_id" | "rx_model" | "_rev" | `rxdbMeta`>,
  ) => Promise<LibrarySyncDocument>
}

export type LibrarySyncCollection = RxCollection<
  LibrarySyncDocType,
  object,
  LibrarySyncCollectionMethods
>

export const librarySyncSchema: RxJsonSchema<
  Omit<LibrarySyncDocType, "rx_model" | "_rev" | `rxdbMeta`> & {
    data?: string
  }
> = {
  title: "dataSourceSchema",
  version: 3,
  type: "object",
  primaryKey: `_id`,
  properties: {
    _id: { type: `string`, maxLength: 100 },
    type: { type: "string", final: true },
    lastSyncedAt: { type: ["number", "null"] },
    syncStatus: { type: ["string", "null"] },
    lastSyncErrorCode: { type: ["string", "null"] },
    data: { type: "string" },
    data_v2: { type: "object" },
    credentials: { type: ["object", "null"] },
    createdAt: { type: "string" },
    modifiedAt: { type: ["string", "null"] },
    isProtected: { type: ["boolean"], final: false },
    name: { type: ["string", "null"] },
    tags: { type: ["array", "null"] },
    directives: { type: "array" },
    metadataFileDownloadEnabled: { type: ["boolean", "null"] },
    shelfFolders: { type: ["string", "null"] },
    ...getReplicationProperties(`datasource`),
  },
  required: [],
}

export const librarySyncConflictHandler =
  createMergingConflictHandler<LibrarySyncDocType>({
    fields: {
      directives: mergeListBy(({ target }) => toItemIdentityKey(target)),
      tags: mergeIds,
    },
  })

export const migrationStrategies: MigrationStrategies = {
  1: (oldDoc: Record<string, unknown>) => oldDoc,
  2: (oldDoc: Record<string, unknown>) => oldDoc,
  3: (oldDoc: Record<string, unknown>) => oldDoc,
}

export const librarySyncCollectionMethods: LibrarySyncCollectionMethods = {
  post: async function (this: LibrarySyncCollection, json) {
    return this.insert({ _id: generateId(), ...json } as LibrarySyncDocType)
  },
}
