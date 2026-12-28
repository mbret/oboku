import type { Manifest } from "@prose-reader/shared"
import pdfjsViewerInlineCss from "pdfjs-dist/web/pdf_viewer.css?inline"
import { describe, expect, it, onTestFinished, vi } from "vitest"
import scannedPagePdfUrl from "./fixtures/scanned-page.pdf?url"

const { getBookFile } = vi.hoisted(function createGetBookFileSpy() {
  return { getBookFile: vi.fn() }
})

vi.mock("../../download/getBookFile.shared", function mockGetBookFile() {
  return { getBookFile }
})

import { createAppReader } from "../createAppReader"
import { webStreamer } from "./webStreamer"

const BOOK_ID = "scanned-book"

/**
 * The darkest gray, from 0 for black to 255 for white, in the middle tenth of
 * a canvas.
 */
const readDarkestGrayAtCenter = (canvas: HTMLCanvasElement) => {
  const context = canvas.getContext("2d")

  if (!context) throw new Error("The canvas has no 2d context")

  const { data } = context.getImageData(
    Math.floor(canvas.width * 0.45),
    Math.floor(canvas.height * 0.45),
    Math.max(1, Math.floor(canvas.width * 0.1)),
    Math.max(1, Math.floor(canvas.height * 0.1)),
  )
  let darkestGray = 255

  for (let index = 0; index < data.length; index += 4) {
    const gray =
      ((data[index] ?? 255) +
        (data[index + 1] ?? 255) +
        (data[index + 2] ?? 255)) /
      3

    darkestGray = Math.min(darkestGray, gray)
  }

  return darkestGray
}

const openScannedPdf = async () => {
  const pdf = await (await fetch(scannedPagePdfUrl)).blob()

  getBookFile.mockResolvedValue({
    data: new File([pdf], "scanned-page.pdf", { type: "application/pdf" }),
  })

  const response = await webStreamer.fetchManifest({
    key: BOOK_ID,
    baseUrl: `http://localhost/streamer/${BOOK_ID}/`,
  })
  const manifest: Manifest = await response.json()
  const container = document.createElement("div")

  container.style.width = "400px"
  container.style.height = "600px"
  document.body.append(container)

  const reader = createAppReader({
    manifest,
    pdf: {
      pdfjsViewerInlineCss,
      getArchiveForItem: function holdPdfArchive() {
        return webStreamer.accessArchive(BOOK_ID)
      },
    },
    narration: { sources: [] },
  })

  reader.mount(container)

  onTestFinished(function closeScannedPdf() {
    reader.destroy()
    container.remove()
    webStreamer.prune()
  })

  return container
}

describe("webStreamer", () => {
  it("draws the scan of a scanned PDF page, which pdf.js decodes with its wasm decoders", async () => {
    const container = await openScannedPdf()

    // fixtures/scanned-page.pdf is one JBIG2 scan: white, with a black square
    // in the middle.
    await vi.waitFor(
      function expectScanDrawn() {
        const canvas = container.querySelector("canvas")

        if (!canvas || canvas.width === 0) {
          throw new Error("The page is not drawn yet")
        }

        expect(readDarkestGrayAtCenter(canvas)).toBeLessThan(50)
      },
      { timeout: 10_000, interval: 100 },
    )
  })
})
