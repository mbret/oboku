import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { listKoofrFilesRecursively } from "./index"

const credentials = { username: "reader@example.com", password: "secret" }
const folder = { mountId: "4c1b5a3e-0000-4000-8000-000000000001", path: "/" }
const encoder = new TextEncoder()

const toFile = (name: string, type: "file" | "dir") => ({
  name,
  type,
  modified: Date.parse("2026-01-01T00:00:00.000Z"),
  size: type === "dir" ? 0 : 1024,
  contentType: type === "dir" ? "" : "application/epub+zip",
})

const toLine = (path: string, file: ReturnType<typeof toFile>) =>
  JSON.stringify({ type: "file", path, file })

const rootLine = toLine("/", toFile("", "dir"))

/**
 * A body that gives one chunk each time it is read, and records when its
 * reader cancels it. A body that `stallsAfterLastChunk` never ends, like a
 * long answer that is still arriving.
 */
const toChunkedBody = (
  chunks: ReadonlyArray<Uint8Array<ArrayBuffer>>,
  { stallsAfterLastChunk = false } = {},
) => {
  const remainingChunks = [...chunks]
  const onCancel = vi.fn()
  const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      const chunk = remainingChunks.shift()

      if (chunk) return controller.enqueue(chunk)

      if (stallsAfterLastChunk)
        return new Promise<void>(function neverSettle() {})

      controller.close()
    },
    cancel: onCancel,
  })

  return { body, onCancel }
}

const splitAt = (text: string, byteOffset: number) => {
  const bytes = encoder.encode(text)

  return [bytes.slice(0, byteOffset), bytes.slice(byteOffset)]
}

const answerWith = (body: ReadableStream<Uint8Array<ArrayBuffer>>) =>
  vi.mocked(globalThis.fetch).mockResolvedValueOnce(new Response(body))

const listAll = () =>
  Array.fromAsync(listKoofrFilesRecursively(credentials, folder))

describe("listKoofrFilesRecursively", () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    globalThis.fetch = vi.fn()
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    vi.resetAllMocks()
  })

  it("reads a line that two chunks of Koofr's answer split", async () => {
    const dune = toFile("Dune.epub", "file")
    const answer = `${rootLine}\n${toLine("/Dune.epub", dune)}\n`
    const splitInsideDuneLine = encoder.encode(rootLine).length + 20
    answerWith(toChunkedBody(splitAt(answer, splitInsideDuneLine)).body)

    await expect(listAll()).resolves.toEqual([
      { path: "/Dune.epub", file: dune },
    ])
  })

  it("reads a character whose UTF-8 bytes two chunks split", async () => {
    const book = toFile("📚 Dune.epub", "file")
    const answer = `${rootLine}\n${toLine("/📚 Dune.epub", book)}`
    const emojiOffset = encoder.encode(
      answer.slice(0, answer.indexOf("📚")),
    ).length
    const splitInsideEmoji = emojiOffset + 2
    answerWith(toChunkedBody(splitAt(answer, splitInsideEmoji)).body)

    await expect(listAll()).resolves.toEqual([
      { path: "/📚 Dune.epub", file: book },
    ])
  })

  it("reads the last line of an answer that ends without a newline", async () => {
    const dune = toFile("Dune.epub", "file")
    const emma = toFile("Emma.epub", "file")
    const answer = [
      rootLine,
      toLine("/Dune.epub", dune),
      toLine("/Emma.epub", emma),
    ].join("\n")
    answerWith(toChunkedBody([encoder.encode(answer)]).body)

    await expect(listAll()).resolves.toEqual([
      { path: "/Dune.epub", file: dune },
      { path: "/Emma.epub", file: emma },
    ])
  })

  it("skips empty lines", async () => {
    const books = toFile("Books", "dir")
    const answer = `\n${rootLine}\n\n${toLine("/Books", books)}\n\n`
    answerWith(toChunkedBody([encoder.encode(answer)]).body)

    await expect(listAll()).resolves.toEqual([{ path: "/Books", file: books }])
  })

  it("fails with Koofr's message on an error line, and stops reading the answer", async () => {
    const errorLine = JSON.stringify({
      type: "error",
      path: "/Locked",
      error: { code: "Forbidden", message: "Access denied" },
    })
    const { body, onCancel } = toChunkedBody(
      [encoder.encode(`${rootLine}\n${errorLine}\n`)],
      { stallsAfterLastChunk: true },
    )
    answerWith(body)

    await expect(listAll()).rejects.toThrow("Access denied")
    await vi.waitFor(() => expect(onCancel).toHaveBeenCalledOnce())
  })
})
