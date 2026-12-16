import { createApiClient } from "@oboku/shared"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { HttpApiClientWeb } from "../../../../../http"
import type { Download } from "../../../../../http/useDownload"
import type { SynologyConnectorSession } from "../../../common/client"
import { downloadSynologyDriveBlob } from "./client"

const API_URL = "https://api.oboku.test"
const BOOK_BYTES = "epub bytes"

const session: SynologyConnectorSession = {
  auth: { baseUrl: "https://nas.example.com", username: "alice" },
  sid: "dsm-session-id",
  proxyThroughServer: false,
}

const createHttpClientApi = (api: typeof fetch) =>
  // The download only calls the API through `sdkClient`; the double cast lets
  // a client on a stubbed fetch stand in for the full client.
  ({
    sdkClient: createApiClient({
      baseUrl: API_URL,
      throwOnError: true,
      fetch: api,
    }),
  }) as unknown as HttpApiClientWeb

describe("downloadSynologyDriveBlob", () => {
  afterEach(function restoreFetch() {
    vi.unstubAllGlobals()
  })

  it("reads the name and downloads the book through oboku's server, reaching no NAS, with a session that the server opened", async () => {
    const nas = vi.fn<typeof fetch>()
    vi.stubGlobal("fetch", nas)
    const api = vi.fn<typeof fetch>(async function answerAsServer(request) {
      const isItemRequest =
        request instanceof Request && request.url.endsWith("/files/get")

      return isItemRequest
        ? Response.json({
            fileId: "42",
            hasChildren: false,
            id: "file:42",
            name: "Dune.epub",
            type: "file",
          })
        : new Response(BOOK_BYTES, {
            headers: { "Content-Type": "application/octet-stream" },
          })
    })
    const download = vi.fn<Download>()

    const book = await downloadSynologyDriveBlob({
      download,
      fileId: "42",
      httpClientApi: createHttpClientApi(api),
      onDownloadProgress: vi.fn(),
      session: { ...session, proxyThroughServer: true, allowSelfSigned: true },
      signal: new AbortController().signal,
    })

    expect(book.fileName).toBe("Dune.epub")
    expect(await book.data.text()).toBe(BOOK_BYTES)
    const serverSession = {
      url: session.auth.baseUrl,
      sid: session.sid,
      allowSelfSigned: true,
    }
    const apiRequests = await Promise.all(
      api.mock.calls.map(async function readApiRequest([request]) {
        if (!(request instanceof Request)) throw new Error("Not a Request")

        return { url: request.url, body: await request.json() }
      }),
    )
    expect(apiRequests).toEqual([
      {
        url: `${API_URL}/connectors/synology-drive/files/get`,
        body: { ...serverSession, fileId: "42" },
      },
      {
        url: `${API_URL}/connectors/synology-drive/files/download`,
        body: { ...serverSession, fileId: "42" },
      },
    ])
    expect(nas).not.toHaveBeenCalled()
    expect(download).not.toHaveBeenCalled()
  })
})
