import type {
  LinkDocTypeForSource,
  SynologyDriveConnectorDocType,
} from "@oboku/shared"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HttpApiClientWeb, HttpClientApiContext } from "../../../http"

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
import {
  BOOK_BYTES,
  NAS_SID,
  NAS_URL,
  readProxiedUrls,
  stubNasAndApi,
} from "./nas.fixture"

const PASSWORD = "dsm-password"

const nasConnector: SynologyDriveConnectorDocType = {
  id: "nas",
  type: "synology-drive",
  url: NAS_URL,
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

const renderDownloadBook = () => {
  const onError = vi.fn()
  const onResolve = vi.fn()

  render(
    <QueryClientProvider client={new QueryClient()}>
      <HttpClientApiContext.Provider value={new HttpApiClientWeb()}>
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
  afterEach(function cleanUpDownload() {
    cleanup()
    clearSynologyDriveSession()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it("signs in and downloads the book through oboku's server when the connector uses it as a proxy", async () => {
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...nasConnector, proxyThroughServer: true, password: PASSWORD },
    })
    const { api, nas } = stubNasAndApi()

    const { onError, onResolve } = renderDownloadBook()

    await expect.poll(() => onResolve.mock.calls).toHaveLength(1)
    const result = onResolve.mock.lastCall?.[0]
    expect(result?.fileName).toBe("Dune.epub")
    expect(await result?.data.text()).toBe(BOOK_BYTES)
    const proxiedUrls = await readProxiedUrls(api)
    expect(proxiedUrls.map((url) => url.pathname)).toEqual([
      "/webapi/auth.cgi",
      "/webapi/entry.cgi",
      "/webapi/entry.cgi",
    ])
    expect(proxiedUrls[0]?.searchParams.get("passwd")).toBe(PASSWORD)
    expect(
      proxiedUrls.slice(1).map((url) => url.searchParams.get("_sid")),
    ).toEqual([NAS_SID, NAS_SID])
    expect(nas).not.toHaveBeenCalled()
    expect(mocks.download).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
  })

  it("signs in and downloads the book from the NAS without the setting", async () => {
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...nasConnector, password: PASSWORD },
    })
    mocks.download.mockResolvedValue({
      data: new Blob([BOOK_BYTES]),
      headers: { "content-type": "application/epub+zip" },
      status: 200,
      statusText: "OK",
    })
    const { api } = stubNasAndApi()

    const { onError, onResolve } = renderDownloadBook()

    await expect.poll(() => onResolve.mock.calls).toHaveLength(1)
    const result = onResolve.mock.lastCall?.[0]
    expect(result?.fileName).toBe("Dune.epub")
    expect(await result?.data.text()).toBe(BOOK_BYTES)
    expect(mocks.download).toHaveBeenCalledWith(
      expect.objectContaining({
        url: expect.stringContaining(`${NAS_URL}/webapi/entry.cgi`),
      }),
    )
    expect(api).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
  })
})
