import {
  createApiClient,
  type LinkDocTypeForSource,
  type SynologyDriveConnectorDocType,
} from "@oboku/shared"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HttpClientApiContext, type HttpApiClientWeb } from "../../../../http"

const mocks = vi.hoisted(function createDownloadMocks() {
  return { extractConnectorData: vi.fn() }
})

vi.mock(
  "../../../../connectors/useExtractConnectorData",
  function mockExtractConnectorData() {
    return {
      useExtractConnectorData: function useExtractConnectorData() {
        return { mutateAsync: mocks.extractConnectorData }
      },
    }
  },
)

import {
  clearSynologyDriveSession,
  synologyDriveSessionSignal,
} from "./auth/auth"
import { DownloadBook } from "./DownloadBook"

const BOOK_BYTES = "epub bytes"
const PASSWORD = "dsm-password"
const DSM_SESSION_ID = "dsm-session-id"

const nasConnector: SynologyDriveConnectorDocType = {
  id: "nas",
  type: "synology-drive",
  url: "https://nas.example.com:5001",
  username: "reader",
  passwordAsSecretId: "nas-secret",
}

const proxiedNasConnectorData = {
  ...nasConnector,
  proxyThroughServer: true,
  password: PASSWORD,
}

const duneLink: LinkDocTypeForSource<"synology-drive"> = {
  _id: "link-dune",
  _rev: "1",
  rxdbMeta: { lwt: 0 },
  type: "synology-drive",
  data: { connectorId: nasConnector.id, fileId: "8" },
  book: "book-dune",
  rx_model: "link",
  modifiedAt: null,
  createdAt: "2026-11-16T00:00:00.000Z",
}

const stubNas = () => {
  const nas = vi.fn<typeof fetch>(async function answerDsmSignIn() {
    return Response.json({ success: true, data: { sid: DSM_SESSION_ID } })
  })
  vi.stubGlobal("fetch", nas)

  return nas
}

const toRoute = (request: Parameters<typeof fetch>[0]) =>
  request instanceof Request ? new URL(request.url).pathname : ""

/** oboku's server, which signs in to the NAS, reads the book's item and downloads it. */
const answerAsServer = vi.fn<typeof fetch>(
  async function answerAsServer(request) {
    const route = toRoute(request)

    if (route.endsWith("/sign-in"))
      return Response.json({ sid: DSM_SESSION_ID })

    if (route.endsWith("/files/get")) {
      return Response.json({
        fileId: "8",
        hasChildren: false,
        id: "file:8",
        name: "Dune.epub",
        type: "file",
      })
    }

    return new Response(BOOK_BYTES, {
      headers: { "Content-Type": "application/octet-stream" },
    })
  },
)

const renderDownloadBook = (api: typeof fetch) => {
  // DownloadBook only calls the API through `sdkClient`; the double cast lets
  // a client on a stubbed fetch stand in for the full client.
  const httpClientApi = {
    sdkClient: createApiClient({
      baseUrl: "https://api.oboku.test",
      throwOnError: true,
      fetch: api,
    }),
  } as unknown as HttpApiClientWeb
  const onError = vi.fn()
  const onResolve = vi.fn()

  render(
    <QueryClientProvider client={new QueryClient()}>
      <HttpClientApiContext.Provider value={httpClientApi}>
        <DownloadBook
          link={duneLink}
          onDownloadProgress={vi.fn()}
          onError={onError}
          onResolve={onResolve}
          signal={new AbortController().signal}
        />
      </HttpClientApiContext.Provider>
    </QueryClientProvider>,
  )

  return { onError, onResolve }
}

describe("DownloadBook (Synology Drive)", () => {
  afterEach(() => {
    cleanup()
    clearSynologyDriveSession()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it("signs in through oboku's server and downloads the book through it, reaching no NAS, when the connector uses it as a proxy", async () => {
    mocks.extractConnectorData.mockResolvedValue({
      data: proxiedNasConnectorData,
    })
    const nas = stubNas()

    const { onError, onResolve } = renderDownloadBook(answerAsServer)

    await expect.poll(() => onResolve.mock.calls).toHaveLength(1)
    const result = onResolve.mock.lastCall?.[0]
    expect(result?.fileName).toBe("Dune.epub")
    expect(await result?.data.text()).toBe(BOOK_BYTES)
    expect(
      answerAsServer.mock.calls.map(([request]) => toRoute(request)),
    ).toEqual([
      "/connectors/synology-drive/sign-in",
      "/connectors/synology-drive/files/get",
      "/connectors/synology-drive/files/download",
    ])
    expect(nas).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
  })

  it("forgets the session when a download through oboku's server fails", async () => {
    mocks.extractConnectorData.mockResolvedValue({
      data: proxiedNasConnectorData,
    })
    const api = vi.fn<typeof fetch>(async function failDownload(request) {
      const isDownload = toRoute(request).endsWith("/files/download")

      return isDownload
        ? Response.json({ errors: [] }, { status: 502 })
        : answerAsServer(request)
    })

    const { onError, onResolve } = renderDownloadBook(api)

    await expect.poll(() => onError.mock.calls).toHaveLength(1)
    expect(api.mock.calls.map(([request]) => toRoute(request))).toContain(
      "/connectors/synology-drive/files/download",
    )
    expect(onResolve).not.toHaveBeenCalled()
    expect(synologyDriveSessionSignal.getValue()).toBeUndefined()
  })
})
