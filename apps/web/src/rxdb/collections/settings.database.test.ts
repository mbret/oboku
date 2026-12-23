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
import { settingsSchema } from "./settings"

const webdavConnector: WebdavConnectorDocType = {
  id: "webdav-connector",
  type: "webdav",
  url: "https://nas.example.com/dav",
  username: "reader",
  passwordAsSecretId: "password-secret",
}

// The cast stands for a connector that a newer version of the app stored: its
// type is not in this version's union.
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

describe("settings collection", () => {
  it("keeps the connectors stored with the schema before OPDS", async () => {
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
    await database.settings.postConnector(connectorOfUnknownType)
    await database.settings.postConnector(webdavConnector)

    const { result } = renderHook(() => useConnectors({ type: "webdav" }), {
      wrapper,
    })

    await waitFor(() => expect(result.current.data).toEqual([webdavConnector]))
  })

  it("keeps a connector of an unknown type when another one is edited and deleted", async () => {
    const database = await openTestDatabase()
    await database.settings.postConnector(connectorOfUnknownType)
    await database.settings.postConnector(webdavConnector)

    await database.settings.patchConnector(webdavConnector.id, {
      username: "new-reader",
    })
    const settings = await database.settings.deleteConnector(webdavConnector.id)

    expect(settings.connectors).toEqual([connectorOfUnknownType])
  })
})
