import type { SynologyFileStationConnectorDocType } from "@oboku/shared"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(function createSessionChipMocks() {
  return { useConnector: vi.fn() }
})

vi.mock("../../../connectors/useConnector", function mockConnector() {
  return { useConnector: mocks.useConnector }
})

vi.mock("../../../queries/persister", function mockPersister() {
  return {
    persistBuster: "test",
    persister: {
      persistClient: vi.fn(async function persistNothing() {}),
      restoreClient: vi.fn(async function restoreNothing() {
        return undefined
      }),
      removeClient: vi.fn(async function removeNothing() {}),
    },
  }
})

import { resetSessionQueries } from "../../../queries/resetSessionQueries"
import { SynologySessionChip } from "./SynologySessionChip"
import { createSynologySessionQueryOptions } from "./useSynologySession"

const nasConnector: SynologyFileStationConnectorDocType = {
  id: "nas",
  type: "synology-file-station",
  url: "https://nas.example.com:5001",
  username: "reader",
  passwordAsSecretId: "nas-secret",
}

const nasSession = {
  auth: { baseUrl: nasConnector.url, username: nasConnector.username },
  sid: "nas-session-id",
  proxyThroughServer: false,
}

const renderChip = (queryClient: QueryClient) => {
  mocks.useConnector.mockReturnValue({ data: nasConnector })

  render(
    <QueryClientProvider client={queryClient}>
      <SynologySessionChip
        connectorId={nasConnector.id}
        connectorType="synology-file-station"
      />
    </QueryClientProvider>,
  )
}

describe("SynologySessionChip", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("shows Signed in while oboku keeps a session for the connector", async () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(
      createSynologySessionQueryOptions({ connector: nasConnector }).queryKey,
      nasSession,
    )

    renderChip(queryClient)

    expect(await screen.findByText("Signed in")).toBeTruthy()
  })

  it("shows nothing for a connector without a session, and does not sign in", () => {
    const queryClient = new QueryClient()

    renderChip(queryClient)

    expect(screen.queryByText("Signed in")).toBeNull()
    expect(queryClient.isFetching()).toBe(0)
  })

  it("hides once the account's queries are reset at sign-out", async () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(
      createSynologySessionQueryOptions({ connector: nasConnector }).queryKey,
      nasSession,
    )
    renderChip(queryClient)
    await screen.findByText("Signed in")

    await act(function resetAccountQueries() {
      return resetSessionQueries(queryClient)
    })

    expect(screen.queryByText("Signed in")).toBeNull()
  })
})
