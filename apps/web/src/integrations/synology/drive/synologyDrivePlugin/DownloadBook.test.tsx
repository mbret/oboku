import { activateLocale } from "../../../../i18n/activateLocale"
import {
  type LinkDocTypeForSource,
  ObokuErrorCode,
  type SynologyDriveConnectorDocType,
} from "@oboku/shared"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { CancelError } from "../../../../errors/errors.shared"
import { HttpClientApiContext } from "../../../../http"

import { createTestHttpClientApi } from "../../../plugins/common/testing/testHttpClientApi"

const mocks = vi.hoisted(function createDownloadMocks() {
  return { extractConnectorData: vi.fn(), connectors: vi.fn() }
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

vi.mock("../../../../rxdb/RxDbProvider", async function mockRxDbProvider() {
  const { createFakeSettingsDatabaseModule } = await import(
    "../../common/testing/fakeSettingsDatabase"
  )

  return createFakeSettingsDatabaseModule(function listSavedConnectors() {
    return mocks.connectors()
  })
})

import { createSynologySessionQueryOptions } from "../../common/synologySessionQueryOptions"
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

const proxiedNasConnector = { ...nasConnector, proxyThroughServer: true }

const saveProxiedConnector = () => {
  mocks.connectors.mockReturnValue([proxiedNasConnector])
  mocks.extractConnectorData.mockResolvedValue({
    data: { ...proxiedNasConnector, password: PASSWORD },
  })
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

const isDownloadRequest = (request: Parameters<typeof fetch>[0]) =>
  toRoute(request).endsWith("/files/download")

const refuseSession = () =>
  Response.json(
    {
      errors: [
        { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED },
      ],
    },
    { status: 400 },
  )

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

const renderDownloadBook = (
  api: typeof fetch,
  {
    signal = new AbortController().signal,
    queryClient = new QueryClient(),
  }: { signal?: AbortSignal; queryClient?: QueryClient } = {},
) => {
  const httpClientApi = createTestHttpClientApi({ fetch: api })
  const onError = vi.fn()
  const onResolve = vi.fn()

  render(
    <QueryClientProvider client={queryClient}>
      <HttpClientApiContext.Provider value={httpClientApi}>
        <DownloadBook
          link={duneLink}
          onDownloadProgress={vi.fn()}
          onError={onError}
          onResolve={onResolve}
          signal={signal}
        />
      </HttpClientApiContext.Provider>
    </QueryClientProvider>,
  )

  return { onError, onResolve }
}

describe("DownloadBook (Synology Drive)", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it("signs in through oboku's server and downloads the book through it, reaching no NAS, when the connector uses it as a proxy", async () => {
    saveProxiedConnector()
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

  it("signs in again and downloads the book when the NAS refuses the session", async () => {
    saveProxiedConnector()
    const refuseFirstDownload = vi.fn<typeof fetch>()
    refuseFirstDownload.mockImplementation(
      async function answerRefusingFirstDownload(request) {
        const downloadRequests = refuseFirstDownload.mock.calls.filter(
          ([sent]) => isDownloadRequest(sent),
        )
        const isFirstDownload =
          isDownloadRequest(request) && downloadRequests.length === 1

        return isFirstDownload ? refuseSession() : answerAsServer(request)
      },
    )

    const { onError, onResolve } = renderDownloadBook(refuseFirstDownload)

    await expect.poll(() => onResolve.mock.calls).toHaveLength(1)
    expect(
      refuseFirstDownload.mock.calls.map(([request]) => toRoute(request)),
    ).toEqual([
      "/connectors/synology-drive/sign-in",
      "/connectors/synology-drive/files/get",
      "/connectors/synology-drive/files/download",
      "/connectors/synology-drive/sign-in",
      "/connectors/synology-drive/files/get",
      "/connectors/synology-drive/files/download",
    ])
    expect(onError).not.toHaveBeenCalled()
  })

  it("downloads nothing when the download is cancelled during the sign-in", async () => {
    saveProxiedConnector()
    const signInAnswer = Promise.withResolvers<Response>()
    const holdSignIn = vi.fn<typeof fetch>(
      async function answerAfterSignInReleased(request) {
        return toRoute(request).endsWith("/sign-in")
          ? signInAnswer.promise
          : answerAsServer(request)
      },
    )
    const cancellation = new AbortController()
    const queryClient = new QueryClient()
    const { queryKey } = createSynologySessionQueryOptions({
      connector: proxiedNasConnector,
    })

    const { onError, onResolve } = renderDownloadBook(holdSignIn, {
      signal: cancellation.signal,
      queryClient,
    })
    await expect.poll(() => holdSignIn.mock.calls).toHaveLength(1)
    cancellation.abort()
    await expect.poll(() => onError.mock.calls).toHaveLength(1)
    signInAnswer.resolve(Response.json({ sid: DSM_SESSION_ID }))
    await expect
      .poll(() => queryClient.getQueryData(queryKey)?.sid)
      .toBe(DSM_SESSION_ID)
    await new Promise(function flushPendingPromises(resolve) {
      setTimeout(resolve)
    })

    expect(onError.mock.lastCall?.[0]).toBeInstanceOf(CancelError)
    expect(holdSignIn.mock.calls.map(([request]) => toRoute(request))).toEqual([
      "/connectors/synology-drive/sign-in",
    ])
    expect(onResolve).not.toHaveBeenCalled()
  })

  it("reports the download as denied when the NAS refuses the new session too", async () => {
    saveProxiedConnector()
    const refuseDownloads = vi.fn<typeof fetch>(
      async function answerRefusingDownloads(request) {
        return isDownloadRequest(request)
          ? refuseSession()
          : answerAsServer(request)
      },
    )

    const { onError, onResolve } = renderDownloadBook(refuseDownloads)

    await expect.poll(() => onError.mock.calls).toHaveLength(1)
    expect(onError.mock.lastCall?.[0]).toEqual(
      new Error(
        "Synology Drive denied the download. The selected connector may need to be updated.",
      ),
    )
    expect(onResolve).not.toHaveBeenCalled()
  })
})
