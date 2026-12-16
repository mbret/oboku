import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, renderHook, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { MemoryRouter } from "react-router"
import { removeRxDatabase } from "rxdb"
import { getRxStorageDexie } from "rxdb/plugins/storage-dexie"
import { firstValueFrom } from "rxjs"
import { describe, expect, it, onTestFinished, vi } from "vitest"

const mocks = vi.hoisted(function createIntegrationScreenMocks() {
  return { extractConnectorData: vi.fn() }
})

vi.mock(
  "../../../connectors/useExtractConnectorData",
  function mockExtractConnectorData() {
    return {
      useExtractConnectorData: function useExtractConnectorData() {
        return { mutateAsync: mocks.extractConnectorData }
      },
    }
  },
)

import { HttpClientApiContext } from "../../../http"
import { RXDB_DATABASE_NAME } from "../../../rxdb/constants.shared"
import { getLatestDatabase, useReCreateDb } from "../../../rxdb/RxDbProvider"
import type { SynologyConnectorSession } from "./client"
import { SynologyIntegrationScreen } from "./SynologyIntegrationScreen"
import { createTestHttpClientApi } from "./testing/testHttpClientApi"
import {
  type SynologySessionSource,
  useWithSynologySession,
} from "./useWithSynologySession"

const BOOKS_NAS_URL = "https://books.example.com:5001"
const PHOTOS_NAS_URL = "https://photos.example.com:5001"

const fileStationSessionSource: SynologySessionSource = {
  connectorType: "synology-file-station",
  signIn: async function signInToNas({ connection }) {
    return {
      auth: { baseUrl: connection.url, username: connection.username },
      sid: "dsm-session-id",
      proxyThroughServer: false,
    }
  },
}

async function readSession(session: SynologyConnectorSession) {
  return session
}

async function createDatabaseWithTwoNasConnectors() {
  await removeRxDatabase(RXDB_DATABASE_NAME, getRxStorageDexie())

  const queryClient = new QueryClient()
  const httpClientApi = createTestHttpClientApi({
    fetch: vi.fn<typeof fetch>(),
  })
  const wrapper = function ProvidersWrapper({
    children,
  }: {
    children: ReactNode
  }) {
    return (
      <QueryClientProvider client={queryClient}>
        <HttpClientApiContext.Provider value={httpClientApi}>
          <MemoryRouter>{children}</MemoryRouter>
        </HttpClientApiContext.Provider>
      </QueryClientProvider>
    )
  }
  const { result, unmount } = renderHook(useReCreateDb, { wrapper })
  onTestFinished(unmount)

  await result.current.mutateAsync({})
  const database = await firstValueFrom(getLatestDatabase())
  onTestFinished(async function removeDatabase() {
    await database.remove()
  })
  for (const url of [BOOKS_NAS_URL, PHOTOS_NAS_URL]) {
    await database.settings.postConnector({
      type: "synology-file-station",
      url,
      username: "reader",
      passwordAsSecretId: `${url}-secret`,
    })
  }
  const settings = await database.settings.findOne("settings").exec()
  const booksNasConnector = settings?.connectors?.find(
    (connector) => "url" in connector && connector.url === BOOKS_NAS_URL,
  )

  if (!booksNasConnector) throw new Error("The connector was not saved")

  return { wrapper, booksNasConnector }
}

describe("SynologyIntegrationScreen with the settings database", () => {
  it("shows Signed in on the connector that oboku signed in with, and only on it", async () => {
    const { wrapper, booksNasConnector } =
      await createDatabaseWithTwoNasConnectors()
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...booksNasConnector, password: "dsm-password" },
    })
    const { result } = renderHook(
      function useFileStationSession() {
        return useWithSynologySession(fileStationSessionSource)
      },
      { wrapper },
    )
    render(
      <SynologyIntegrationScreen
        connectorType="synology-file-station"
        title="Synology File Station"
      />,
      { wrapper },
    )
    await screen.findByText(PHOTOS_NAS_URL)

    await result.current(booksNasConnector.id, readSession)

    const signedInEntry = await screen.findByRole("button", {
      name: /Signed in/,
    })
    expect(signedInEntry.textContent).toContain(BOOKS_NAS_URL)
    expect(screen.getAllByText("Signed in")).toHaveLength(1)
  })
})
