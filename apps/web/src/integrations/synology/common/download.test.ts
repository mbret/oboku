import { activateLocale } from "../../../i18n/activateLocale"
import { beforeAll, describe, expect, it, vi } from "vitest"
import type { Download } from "../../../http/useDownload"
import { downloadSynologyBlob } from "./download"

const downloadAnsweringJson = (body: unknown) =>
  vi.fn<Download>().mockResolvedValue({
    data: new Blob([JSON.stringify(body)], { type: "application/json" }),
    headers: { "content-type": "application/json; charset=utf-8" },
    status: 200,
    statusText: "OK",
  })

const downloadBook = (download: Download) =>
  downloadSynologyBlob({
    download,
    onDownloadProgress: vi.fn(),
    signal: new AbortController().signal,
    urls: ["https://nas.example.com/webapi/entry.cgi"],
  })

describe("downloadSynologyBlob", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  it("reports the error code of a download the NAS refused", async () => {
    await expect(
      downloadBook(
        downloadAnsweringJson({ error: { code: 1002 }, success: false }),
      ),
    ).rejects.toThrow("The download from the Synology NAS failed (1002).")
  })

  it("reports a download the NAS refused without an error code", async () => {
    await expect(
      downloadBook(downloadAnsweringJson({ success: false })),
    ).rejects.toThrow("The download from the Synology NAS failed.")
  })

  it.each([{ body: null }, { body: [] }, { body: { success: "false" } }])(
    "reports $body, which the schema rejects, as JSON instead of file data",
    async ({ body }) => {
      await expect(downloadBook(downloadAnsweringJson(body))).rejects.toThrow(
        "The Synology NAS returned JSON instead of file data.",
      )
    },
  )

  it.each([401, 403])(
    "reports an answer of %i as a session that the NAS refused",
    async (status) => {
      const download = vi
        .fn<Download>()
        .mockRejectedValue({ status, statusText: "", __xmlerror: true })

      await expect(downloadBook(download)).rejects.toMatchObject({
        name: "SynologyAuthenticationError",
        status,
      })
    },
  )
})
