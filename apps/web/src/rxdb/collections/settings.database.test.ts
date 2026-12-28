import type {
  SettingsConnectorDocType,
  WebdavConnectorDocType,
} from "@oboku/shared"
import { renderHook, waitFor } from "@testing-library/react"
import { createRxDatabase } from "rxdb"
import { getRxStorageDexie } from "rxdb/plugins/storage-dexie"
import { wrappedValidateAjvStorage } from "rxdb/plugins/validate-ajv"
import { describe, expect, it } from "vitest"
import { useConnectors } from "../../connectors/useConnectors"
import { openAppTestDatabase } from "../appDatabase.fixture"
import { openTestDatabase } from "../databases.fixture"
import type { Database } from "../databases.shared"
import { settingsSchema } from "./settings"

const webdavConnector: WebdavConnectorDocType = {
  id: "webdav-connector",
  type: "webdav",
  url: "https://nas.example.com/dav",
  username: "reader",
  passwordAsSecretId: "password-secret",
}

// Cast needed: the type is outside this version's union, as a newer app can store.
const connectorOfUnknownType = {
  ...webdavConnector,
  id: "connector-of-unknown-type",
  type: "source-of-a-newer-app",
} as unknown as SettingsConnectorDocType

const storeSettingsOfSchemaVersionZero = async (name: string) => {
  const database = await createRxDatabase({
    name,
    storage: wrappedValidateAjvStorage({ storage: getRxStorageDexie() }),
  })

  const { settings } = await database.addCollections({
    settings: { schema: { ...settingsSchema, version: 0 } },
  })

  await settings.insert({ _id: "settings", connectors: [webdavConnector] })
  await database.close()
}

const storeConnectors = (
  database: Database,
  connectors: SettingsConnectorDocType[],
) => database.settings.incrementalUpsert({ _id: "settings", connectors })

describe("settings collection", () => {
  it("keeps the connectors stored with the first version of the schema", async () => {
    const name = `settings-${crypto.randomUUID()}`
    await storeSettingsOfSchemaVersionZero(name)

    const database = await openTestDatabase(name)
    const settings = await database.settings.findOne("settings").exec()

    expect(settings?.connectors).toEqual([webdavConnector])
  })

  it("stores a Koofr connector, which has no URL", async () => {
    const database = await openTestDatabase()

    const settings = await database.settings.postConnector({
      type: "koofr",
      username: "reader@example.com",
      passwordAsSecretId: "password-secret",
    })

    expect(settings.connectors).toMatchObject([
      { type: "koofr", username: "reader@example.com" },
    ])
  })

  it("lists the connectors of a known type next to one of an unknown type", async () => {
    const { database, wrapper } = await openAppTestDatabase()
    await storeConnectors(database, [connectorOfUnknownType, webdavConnector])

    const { result } = renderHook(() => useConnectors({ type: "webdav" }), {
      wrapper,
    })

    await waitFor(() => expect(result.current.data).toEqual([webdavConnector]))
  })

  it("keeps a connector of an unknown type when another one is edited and deleted", async () => {
    const database = await openTestDatabase()
    await storeConnectors(database, [connectorOfUnknownType, webdavConnector])

    const edited = await database.settings.patchConnector(webdavConnector.id, {
      username: "new-reader",
    })
    expect(edited.connectors).toEqual([
      connectorOfUnknownType,
      { ...webdavConnector, username: "new-reader" },
    ])

    const remaining = await database.settings.deleteConnector(
      webdavConnector.id,
    )
    expect(remaining.connectors).toEqual([connectorOfUnknownType])
  })
})
