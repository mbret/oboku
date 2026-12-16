import type {
  LibrarySyncDocTypeFor,
  SynologyDriveConnectorDocType,
} from "@oboku/shared"
import type createNano from "nano"
import { setPrivateNetworkRequestsAllowed } from "../../../http/userAddressAgents.js"
import { SyncReport } from "../../../library-sync/sync/SyncReport.js"
import {
  answerJson,
  type DsmParams,
  startNas,
} from "../common/synologyRoutes.fixture.js"
import { sourcePlugin as synologyDriveSourcePlugin } from "./index.js"

const BOOKS = { file_id: 101, name: "Books", type: "dir" }
const DUNE = { file_id: 102, name: "Dune.epub", type: "file" }

const ITEMS_BY_PATH: Record<string, unknown[]> = {
  "/mydrive/": [BOOKS],
  "id:101": [DUNE],
}

const librarySync: LibrarySyncDocTypeFor<"synology-drive"> = {
  _id: "data-source",
  _rev: "1-data-source",
  rxdbMeta: { lwt: 0 },
  rx_model: "datasource",
  type: "synology-drive",
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: null,
  lastSyncedAt: null,
  syncStatus: null,
}

const toSynologyDriveData = ({ api, path }: DsmParams) => {
  if (api === "SYNO.API.Auth") return { sid: "sid" }

  if (api === "SYNO.SynologyDrive.TeamFolders") return { items: [] }

  return { items: ITEMS_BY_PATH[path ?? ""] ?? [] }
}

describe("Synology Drive source plugin", () => {
  const syncLibrary = async (
    data_v2: LibrarySyncDocTypeFor<"synology-drive">["data_v2"],
  ) => {
    const { url } = await startNas(
      function answerAsSynologyDrive(params, response) {
        answerJson(response, {
          success: true,
          data: toSynologyDriveData(params),
        })
      },
    )
    const connector: SynologyDriveConnectorDocType = {
      id: "nas",
      type: "synology-drive",
      url,
      username: "reader",
      passwordAsSecretId: "nas-secret",
    }
    // Partial fake: getConnectorById only needs `get`.
    const db = {
      get: async () => ({ _id: "settings", connectors: [connector] }),
    } as unknown as createNano.DocumentScope<unknown>

    return synologyDriveSourcePlugin.sync({
      userName: "reader",
      dataSourceId: "data-source",
      providerCredentials: { password: "nas-password" },
      sourceType: "synology-drive",
      librarySync: { ...librarySync, data_v2 },
      syncReport: new SyncReport("data-source", "reader"),
      db,
    })
  }

  beforeEach(function allowRequestsToTheFakeNas() {
    setPrivateNetworkRequestsAllowed(true)
  })

  afterEach(function disallowPrivateNetworkRequests() {
    setPrivateNetworkRequestsAllowed(false)
  })

  it("syncs everything at the top of My Drive when Everything is on, with no pick", async () => {
    const { items, isPartial } = await syncLibrary({
      connectorId: "nas",
      everything: true,
    })

    expect(isPartial).toBe(false)
    expect(items).toEqual([
      expect.objectContaining({
        name: "Books",
        items: [expect.objectContaining({ name: "Dune.epub" })],
      }),
    ])
  })

  it("refuses a library sync with no pick and without Everything", async () => {
    await expect(syncLibrary({ connectorId: "nas" })).rejects.toThrow(
      "library sync not found or invalid",
    )
  })
})
