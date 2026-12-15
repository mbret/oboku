import {
  ObokuErrorCode,
  type SynologyDriveConnectorDocType,
} from "@oboku/shared"
import type createNano from "nano"
import { describe, expect, it, vi } from "vitest"
import {
  openSynologyConnectorSession,
  type SynologyConnectorSignIn,
} from "./openSynologyConnectorSession.js"

const CONNECTOR: SynologyDriveConnectorDocType = {
  id: "nas",
  type: "synology-drive",
  url: "https://nas.example.com:5001",
  username: "reader",
  passwordAsSecretId: "secret-1",
  allowSelfSigned: true,
}

const createUserDb = (connectors: SynologyDriveConnectorDocType[]) => {
  const db = {
    get: async function getSettings() {
      return { _id: "settings", connectors }
    },
  }

  // Partial fake: the session reads only the settings.
  return db as unknown as createNano.DocumentScope<unknown>
}

const createSignIn = () =>
  vi.fn<SynologyConnectorSignIn["signIn"]>(async (auth, options) => ({
    auth,
    sid: "dsm-session-id",
    allowSelfSigned: options.allowSelfSigned,
  }))

describe("openSynologyConnectorSession", () => {
  it("signs in to the NAS of the connector with its username and the stored password", async () => {
    const signIn = createSignIn()

    await openSynologyConnectorSession({
      connectorId: "nas",
      connectorType: "synology-drive",
      db: createUserDb([CONNECTOR]),
      providerCredentials: { password: "stored-password" },
      signIn,
    })

    expect(signIn).toHaveBeenCalledWith(
      {
        baseUrl: "https://nas.example.com:5001",
        password: "stored-password",
        username: "reader",
      },
      { allowSelfSigned: true },
    )
  })

  it("fails as not found for a connector that the settings do not hold", async () => {
    await expect(
      openSynologyConnectorSession({
        connectorId: "removed",
        connectorType: "synology-drive",
        db: createUserDb([CONNECTOR]),
        providerCredentials: { password: "stored-password" },
        signIn: createSignIn(),
      }),
    ).rejects.toMatchObject({
      code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_CONNECTOR_NOT_FOUND,
    })
  })

  it("fails without a stored password", async () => {
    await expect(
      openSynologyConnectorSession({
        connectorId: "nas",
        connectorType: "synology-drive",
        db: createUserDb([CONNECTOR]),
        providerCredentials: undefined,
        signIn: createSignIn(),
      }),
    ).rejects.toThrow(
      "Synology credentials (password) and connector are required",
    )
  })
})
