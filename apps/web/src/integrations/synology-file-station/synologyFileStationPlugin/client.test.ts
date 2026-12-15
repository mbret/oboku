import { createApiClient } from "@oboku/shared"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { HttpApiClientWeb } from "../../../http"
import type { Download } from "../../../http/useDownload"
import type { SynologyConnectorSession } from "../../synology/client"
import {
  browseSynologyFileStation,
  downloadSynologyFileStationBlob,
} from "./client"

const API_URL = "https://api.oboku.test"
const BOOK_BYTES = "epub bytes"
const BOOK_PATH = "/books/Sci-Fi/Dune.epub"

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

describe("browseSynologyFileStation", () => {
  afterEach(function restoreFetch() {
    vi.unstubAllGlobals()
  })

  it("lists a folder from the NAS, without the folders that DSM keeps for itself", async () => {
    const nas = vi.fn<typeof fetch>(async function answerAsDsm() {
      return Response.json({
        success: true,
        data: {
          files: [
            { isdir: false, name: "Dune.epub", path: "/books/Dune.epub" },
            { isdir: true, name: "@eaDir", path: "/books/@eaDir" },
          ],
          offset: 0,
          total: 2,
        },
      })
    })
    vi.stubGlobal("fetch", nas)
    const api = vi.fn<typeof fetch>()

    const items = await browseSynologyFileStation({
      folderPath: "/books",
      httpClientApi: createHttpClientApi(api),
      session,
    })

    expect(items).toEqual([
      {
        hasChildren: false,
        name: "Dune.epub",
        path: "/books/Dune.epub",
        type: "file",
      },
    ])
    const requestedParams = nas.mock.calls.map(function readParams([input]) {
      return Object.fromEntries(new URL(String(input)).searchParams)
    })
    expect(requestedParams).toEqual([
      expect.objectContaining({
        api: "SYNO.FileStation.List",
        method: "list",
        folder_path: JSON.stringify("/books"),
        _sid: session.sid,
      }),
    ])
    expect(api).not.toHaveBeenCalled()
  })
})

describe("downloadSynologyFileStationBlob", () => {
  afterEach(function restoreFetch() {
    vi.unstubAllGlobals()
  })

  it("downloads the book at its path from the NAS, named after the last part of the path", async () => {
    const api = vi.fn<typeof fetch>()
    const download = vi.fn<Download>().mockResolvedValue({
      data: new Blob([BOOK_BYTES], { type: "application/octet-stream" }),
      headers: { "content-type": "application/octet-stream" },
      status: 200,
      statusText: "OK",
    })

    const book = await downloadSynologyFileStationBlob({
      download,
      filePath: BOOK_PATH,
      httpClientApi: createHttpClientApi(api),
      onDownloadProgress: vi.fn(),
      session,
      signal: new AbortController().signal,
    })

    expect(book.fileName).toBe("Dune.epub")
    expect(await book.data.text()).toBe(BOOK_BYTES)
    const downloadedParams = download.mock.calls.map(function readParams([
      { url },
    ]) {
      return Object.fromEntries(new URL(url ?? "").searchParams)
    })
    expect(downloadedParams).toEqual([
      expect.objectContaining({
        api: "SYNO.FileStation.Download",
        path: JSON.stringify([BOOK_PATH]),
        _sid: session.sid,
      }),
    ])
    expect(api).not.toHaveBeenCalled()
  })

  it("downloads the book at its path through oboku's server, reaching no NAS, with a session that the server opened", async () => {
    const nas = vi.fn<typeof fetch>()
    vi.stubGlobal("fetch", nas)
    const api = vi.fn<typeof fetch>(async function answerAsServer() {
      return new Response(BOOK_BYTES, {
        headers: { "Content-Type": "application/octet-stream" },
      })
    })
    const download = vi.fn<Download>()

    const book = await downloadSynologyFileStationBlob({
      download,
      filePath: BOOK_PATH,
      httpClientApi: createHttpClientApi(api),
      onDownloadProgress: vi.fn(),
      session: { ...session, proxyThroughServer: true, allowSelfSigned: true },
      signal: new AbortController().signal,
    })

    expect(book.fileName).toBe("Dune.epub")
    expect(await book.data.text()).toBe(BOOK_BYTES)
    const apiRequests = await Promise.all(
      api.mock.calls.map(async function readApiRequest([request]) {
        if (!(request instanceof Request)) throw new Error("Not a Request")

        return { url: request.url, body: await request.json() }
      }),
    )
    expect(apiRequests).toEqual([
      {
        url: `${API_URL}/connectors/synology-file-station/files/download`,
        body: {
          url: session.auth.baseUrl,
          sid: session.sid,
          allowSelfSigned: true,
          path: BOOK_PATH,
        },
      },
    ])
    expect(nas).not.toHaveBeenCalled()
    expect(download).not.toHaveBeenCalled()
  })
})
