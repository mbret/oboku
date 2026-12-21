import { Streamer } from "@prose-reader/streamer"
import { getBookFile } from "../../download/getBookFile.shared"
import { getArchiveForZipFile, isPdfFile, isRarFile } from "./archives.shared"
import { getArchiveForRarFile } from "./rarArchive"
import { StreamerFileNotFoundError } from "../../errors/errors.shared"
import { onResourceError } from "./onResourceError.shared"
import { createArchiveFromPdf } from "@prose-reader/enhancer-pdf"
import * as pdfjsLib from "pdfjs-dist"
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url"
import { streamerHooks as cbzStreamerHooks } from "@prose-reader/cbz"
import {
  readingDirectionManifestHook,
  webtoonManifestHook,
} from "./manifestHooks.shared"

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  pdfWorkerUrl,
  import.meta.url,
).toString()

/** The folder of the `pdfjs-dist/wasm` files, which `vite.config.ts` copies. */
const pdfjsWasmUrl = new URL(
  `${import.meta.env.BASE_URL}pdfjs-dist/wasm/`,
  window.location.origin,
).href

export const webStreamer = new Streamer({
  hooks: {
    manifest: [
      readingDirectionManifestHook,
      ...cbzStreamerHooks.manifest,
      webtoonManifestHook,
    ],
    resource: cbzStreamerHooks.resource,
  },
  getArchive: async (bookId) => {
    const file = await getBookFile(bookId)

    if (!file) {
      throw new StreamerFileNotFoundError(`FileNotFoundError`)
    }

    if (isRarFile(file)) {
      return await getArchiveForRarFile(file)
    }

    if (isPdfFile(file)) {
      return await createArchiveFromPdf(
        pdfjsLib.getDocument({
          data: new Uint8Array(await file.data.arrayBuffer()),
          wasmUrl: pdfjsWasmUrl,
        }),
        file.data.name,
      )
    }

    const archive = await getArchiveForZipFile(file)

    return archive
  },
  onError: onResourceError,
})
