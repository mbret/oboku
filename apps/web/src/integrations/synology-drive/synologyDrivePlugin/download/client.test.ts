import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HttpApiClientWeb } from "../../../../http"
import type { Download } from "../../../../http/useDownload"
import type { SynologyDriveSession } from "../client"
import {
  answerAsNas,
  BOOK_BYTES,
  NAS_SID,
  NAS_URL,
  readProxiedUrls,
  stubNasAndApi,
} from "../nas.fixture"
import { downloadSynologyDriveBlob } from "./client"

const session: SynologyDriveSession = {
  auth: { baseUrl: NAS_URL, username: "alice" },
  sid: NAS_SID,
}

const proxiedSession: SynologyDriveSession = {
  ...session,
  proxyThroughServer: true,
}

const downloadAnsweringJson = (body: unknown) =>
  vi.fn<Download>().mockResolvedValue({
    data: new Blob([JSON.stringify(body)], { type: "application/json" }),
    headers: { "content-type": "application/json; charset=utf-8" },
    status: 200,
    statusText: "OK",
  })

const downloadBook = (download: Download) =>
  downloadSynologyDriveBlob({
    download,
    fileId: "42",
    httpClientApi: new HttpApiClientWeb(),
    onDownloadProgress: vi.fn(),
    session,
    signal: new AbortController().signal,
  })

const downloadBookThroughServer = (signal = new AbortController().signal) =>
  downloadSynologyDriveBlob({
    download: vi.fn(),
    fileId: "42",
    httpClientApi: new HttpApiClientWeb(),
    onDownloadProgress: vi.fn(),
    session: proxiedSession,
    signal,
  })

describe("downloadSynologyDriveBlob", () => {
  beforeEach(function answerItemRequests() {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async function answerWithBookItem() {
        return Response.json({ data: { name: "Book.cbz" }, success: true })
      }),
    )
  })

  afterEach(function restoreFetch() {
    vi.unstubAllGlobals()
  })

  it("reports the error code of a download Synology Drive refused", async () => {
    await expect(
      downloadBook(
        downloadAnsweringJson({ error: { code: 1002 }, success: false }),
      ),
    ).rejects.toThrow("Synology Drive download failed (1002).")
  })

  it("reports a download Synology Drive refused without an error code", async () => {
    await expect(
      downloadBook(downloadAnsweringJson({ success: false })),
    ).rejects.toThrow("Synology Drive download failed.")
  })

  it.each([{ body: null }, { body: [] }, { body: { success: "false" } }])(
    "reports $body, which the schema rejects, as JSON instead of file data",
    async ({ body }) => {
      await expect(downloadBook(downloadAnsweringJson(body))).rejects.toThrow(
        "Synology Drive returned JSON instead of file data.",
      )
    },
  )

  it("downloads the book through oboku's server, with the name the NAS gives it, for a connector that uses it as a proxy", async () => {
    const { api, nas } = stubNasAndApi()

    const { data, fileName } = await downloadBookThroughServer()

    expect(fileName).toBe("Dune.epub")
    expect(await data.text()).toBe(BOOK_BYTES)
    const proxiedMethods = (await readProxiedUrls(api)).map((url) =>
      url.searchParams.get("method"),
    )
    expect(proxiedMethods).toEqual(["get", "download"])
    expect(nas).not.toHaveBeenCalled()
  })

  it("sends no download through oboku's server for a cancelled download", async () => {
    const { api } = stubNasAndApi()
    const cancellation = new AbortController()
    cancellation.abort()

    await expect(
      downloadBookThroughServer(cancellation.signal),
    ).rejects.toMatchObject({ originalError: { name: "AbortError" } })
    const proxiedMethods = (await readProxiedUrls(api)).map((url) =>
      url.searchParams.get("method"),
    )
    expect(proxiedMethods).not.toContain("download")
  })

  it("reports the error code of a download Synology Drive refused through oboku's server", async () => {
    stubNasAndApi({
      answerNasThroughServer: function refuseDownload(url) {
        const isDownload = url.searchParams.get("method") === "download"

        return isDownload
          ? Response.json({ error: { code: 1002 }, success: false })
          : answerAsNas(url)
      },
    })

    await expect(downloadBookThroughServer()).rejects.toThrow(
      "Synology Drive download failed (1002).",
    )
  })
})
