import {
  createApiClient,
  type LinkDocTypeForSource,
  type SynologyDriveConnectorDocType,
} from "@oboku/shared"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HttpClientApiContext, type HttpApiClientWeb } from "../../../http"

const mocks = vi.hoisted(function createDownloadMocks() {
  return {
    download: vi.fn(),
    extractConnectorData: vi.fn(),
  }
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

vi.mock("../../../http/useDownload", function mockDownload() {
  return {
    useDownload: function useDownload() {
      return { mutateAsync: mocks.download }
    },
  }
})

import { clearSynologyDriveSession } from "./auth/auth"
import { DownloadBook } from "./DownloadBook"

const API_URL = "https://api.oboku.test"
const BOOK_BYTES = "epub bytes"
const PASSWORD = "dsm-password"

const nasConnector: SynologyDriveConnectorDocType = {
  id: "nas",
  type: "synology-drive",
  url: "https://nas.example.com",
  username: "reader",
  passwordAsSecretId: "nas-secret",
}

const duneLink: LinkDocTypeForSource<"synology-drive"> = {
  _id: "link-dune",
  _rev: "1",
  rxdbMeta: { lwt: 0 },
  type: "synology-drive",
  data: { connectorId: nasConnector.id, fileId: "42" },
  book: "book-dune",
  rx_model: "link",
  modifiedAt: null,
  createdAt: "2026-11-16T00:00:00.000Z",
}

const renderDownloadBook = (api: typeof fetch) => {
  // DownloadBook only calls the API through `sdkClient`; the double cast lets
  // a client on a stubbed fetch stand in for the full client.
  const httpClientApi = {
    sdkClient: createApiClient({
      baseUrl: API_URL,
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
  const nas = vi.fn<typeof fetch>()

  beforeEach(function stubNas() {
    nas.mockImplementation(async function answerAsNas(input) {
      const isSignIn = String(input).includes("/webapi/auth.cgi")

      return Response.json(
        isSignIn
          ? { data: { sid: "dsm-session-id" }, success: true }
          : { data: { name: "Dune.epub" }, success: true },
      )
    })
    vi.stubGlobal("fetch", nas)
  })

  afterEach(function cleanUpDownload() {
    cleanup()
    clearSynologyDriveSession()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it("downloads the book through oboku's server, with the server's file name, when the connector uses it as a proxy", async () => {
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...nasConnector, proxyThroughServer: true, password: PASSWORD },
    })
    const api = vi.fn<typeof fetch>(async function serveBookFile() {
      return new Response(BOOK_BYTES, {
        headers: {
          "Content-Type": "application/epub+zip",
          "Content-Disposition": 'attachment; filename="Dune (1965).epub"',
        },
      })
    })

    const { onError, onResolve } = renderDownloadBook(api)

    await expect.poll(() => onResolve.mock.calls).toHaveLength(1)
    const result = onResolve.mock.lastCall?.[0]
    expect(result?.fileName).toBe("Dune (1965).epub")
    expect(await result?.data.text()).toBe(BOOK_BYTES)
    const apiRequest = api.mock.lastCall?.[0]
    expect(apiRequest).toBeInstanceOf(Request)
    if (!(apiRequest instanceof Request)) return
    expect(apiRequest.url).toBe(`${API_URL}/links/download`)
    expect(await apiRequest.json()).toEqual({
      linkId: duneLink._id,
      providerCredentials: { password: PASSWORD },
    })
    expect(nas).not.toHaveBeenCalled()
    expect(mocks.download).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
  })

  it("signs in and downloads the book from the NAS without the setting, reading the connector once", async () => {
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...nasConnector, password: PASSWORD },
    })
    mocks.download.mockResolvedValue({
      data: new Blob([BOOK_BYTES]),
      headers: { "content-type": "application/epub+zip" },
      status: 200,
      statusText: "OK",
    })
    const api = vi.fn<typeof fetch>()

    const { onError, onResolve } = renderDownloadBook(api)

    await expect.poll(() => onResolve.mock.calls).toHaveLength(1)
    const result = onResolve.mock.lastCall?.[0]
    expect(result?.fileName).toBe("Dune.epub")
    expect(await result?.data.text()).toBe(BOOK_BYTES)
    expect(mocks.extractConnectorData).toHaveBeenCalledTimes(1)
    expect(mocks.download).toHaveBeenCalledWith(
      expect.objectContaining({
        url: expect.stringContaining(`${nasConnector.url}/webapi/entry.cgi`),
      }),
    )
    expect(api).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
  })
})
