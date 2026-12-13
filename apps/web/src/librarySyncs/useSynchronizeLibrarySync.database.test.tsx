import { ObokuErrorCode } from "@oboku/shared"
import { renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { SIGNAL_RESET } from "reactjrx"
import type { RxDocument } from "rxdb"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(function createUseSynchronizeLibrarySyncMocks() {
  return {
    synchronize: vi.fn(),
    useNetworkState: vi.fn(),
  }
})

vi.mock(
  "../integrations/plugins/usePluginSynchronize",
  function mockPluginSynchronize() {
    return {
      usePluginSynchronize: function useMockPluginSynchronize() {
        return mocks.synchronize
      },
    }
  },
)

vi.mock("react-use", async function mockNetworkState(importOriginal) {
  return {
    ...(await importOriginal<typeof import("react-use")>()),
    useNetworkState: mocks.useNetworkState,
  }
})

import { HttpClientApiContext } from "../http"
import type { HttpApiClientWeb } from "../http/HttpClientApi.web"
import { openAppTestDatabase } from "../rxdb/appDatabase.fixture"
import {
  type ReplicationState,
  runningReplicationsSignal,
} from "../rxdb/replication/states"
import { useSynchronizeLibrarySync } from "./useSynchronizeLibrarySync"

const NAS_CREDENTIALS = { password: "nas-password" }

const runLibrarySyncReplication = (
  awaitDocumentPushed: (document: RxDocument) => Promise<void>,
) => {
  // test double: the hook only asks the replication whether a document was pushed
  const replication = { awaitDocumentPushed } as unknown as ReplicationState

  runningReplicationsSignal.update(new Map([["datasource", replication]]))
}

const renderUseSynchronizeLibrarySync = async () => {
  const { database, wrapper: DatabaseWrapper } = await openAppTestDatabase()
  const librarySync = await database.datasource.post({
    type: "synology-drive",
    data_v2: { connectorId: "nas", items: ["books"] },
    lastSyncedAt: null,
    syncStatus: null,
    createdAt: new Date().toISOString(),
    modifiedAt: null,
  })
  const post = vi.fn().mockResolvedValue({ data: {} })
  // test double: the hook only calls the generated client's `post`
  const client = { sdkClient: { post } } as unknown as HttpApiClientWeb

  const { result } = renderHook(useSynchronizeLibrarySync, {
    wrapper: function Providers({ children }: { children: ReactNode }) {
      return (
        <DatabaseWrapper>
          <HttpClientApiContext.Provider value={client}>
            {children}
          </HttpClientApiContext.Provider>
        </DatabaseWrapper>
      )
    },
  })

  const readLibrarySync = async () =>
    (await database.datasource.findOne(librarySync._id).exec())?.toJSON()

  return {
    librarySyncId: librarySync._id,
    post,
    readLibrarySync,
    synchronize: result.current.mutateAsync,
  }
}

describe("useSynchronizeLibrarySync", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.useNetworkState.mockReturnValue({ online: true })
    mocks.synchronize.mockResolvedValue({
      providerCredentials: NAS_CREDENTIALS,
    })
  })

  afterEach(() => {
    runningReplicationsSignal.update(SIGNAL_RESET)
  })

  it("asks oboku's server to sync the library sync only once the server holds it", async () => {
    const { promise: pushed, resolve: completePush } =
      Promise.withResolvers<void>()
    const awaitDocumentPushed = vi.fn<(document: RxDocument) => Promise<void>>(
      () => pushed,
    )
    runLibrarySyncReplication(awaitDocumentPushed)
    const { librarySyncId, post, synchronize } =
      await renderUseSynchronizeLibrarySync()

    const syncing = synchronize(librarySyncId)
    await vi.waitFor(function expectLibrarySyncPushAwaited() {
      expect(awaitDocumentPushed).toHaveBeenCalled()
    })

    const [awaitedLibrarySync] = awaitDocumentPushed.mock.calls[0] ?? []
    expect(awaitedLibrarySync?.get("syncStatus")).toBe("fetching")
    expect(post).not.toHaveBeenCalled()

    completePush()
    await syncing

    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "/datasources/sync",
        body: {
          dataSourceId: librarySyncId,
          providerCredentials: NAS_CREDENTIALS,
        },
      }),
    )
  })

  it("records that oboku's server could not be reached when the library sync fails to reach it", async () => {
    runLibrarySyncReplication(function failPush() {
      return Promise.reject(new Error("The push failed"))
    })
    const { librarySyncId, post, readLibrarySync, synchronize } =
      await renderUseSynchronizeLibrarySync()

    await synchronize(librarySyncId)

    expect(post).not.toHaveBeenCalled()
    expect(await readLibrarySync()).toMatchObject({
      syncStatus: null,
      lastSyncErrorCode: ObokuErrorCode.ERROR_DATASOURCE_NETWORK_UNREACHABLE,
    })
  })
})
