import { createRxDatabase } from "rxdb"
import { getRxStorageDexie } from "rxdb/plugins/storage-dexie"
import { wrappedValidateAjvStorage } from "rxdb/plugins/validate-ajv"
import { describe, expect, it } from "vitest"
import { openTestDatabase } from "../databases.fixture"
import { librarySyncSchema } from "./librarySync"

const koofrLibrarySync = {
  _id: "koofr-sync",
  type: "koofr",
  data_v2: { connectorId: "koofr", everything: true },
  lastSyncedAt: null,
  syncStatus: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  modifiedAt: null,
}

const storeLibrarySyncOfSchemaVersionOne = async (name: string) => {
  const { directives: _, ...propertiesOfVersionOne } =
    librarySyncSchema.properties
  const database = await createRxDatabase({
    name,
    storage: wrappedValidateAjvStorage({ storage: getRxStorageDexie() }),
  })

  const { datasource } = await database.addCollections({
    datasource: {
      schema: {
        ...librarySyncSchema,
        version: 1,
        properties: propertiesOfVersionOne,
      },
      migrationStrategies: {
        1: function keepDocument(oldDoc: Record<string, unknown>) {
          return oldDoc
        },
      },
    },
  })

  await datasource.insert(koofrLibrarySync)
  await database.close()
}

describe("library sync collection", () => {
  it("keeps the library syncs stored with the schema before stored directives", async () => {
    const name = `library-sync-${crypto.randomUUID()}`
    await storeLibrarySyncOfSchemaVersionOne(name)

    const database = await openTestDatabase(name)
    const librarySync = await database.datasource.findOne("koofr-sync").exec()

    expect(librarySync?.toJSON()).toMatchObject(koofrLibrarySync)
  })

  it("stores the directives of a library sync", async () => {
    const database = await openTestDatabase()
    const directives = [
      {
        target: { connectorId: "koofr", mountId: "mount", filePath: "/Books" },
        directives: ["not-shelf"],
      },
    ]

    const librarySync = await database.datasource.post({
      ...koofrLibrarySync,
      type: "koofr",
      directives,
    })

    expect(librarySync.directives).toEqual(directives)
  })
})
