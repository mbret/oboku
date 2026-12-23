import { arrayBufferFileAccessors } from "@prose-reader/archive-reader"
import { describe, expect, it, vi } from "vitest"
import { limitArchiveFileSize } from "./limitArchiveFileSize.js"

const createFile = ({
  size,
  readBytes,
}: {
  size: number
  readBytes: () => Promise<ArrayBuffer>
}) => ({
  dir: false as const,
  basename: "cover.jpg",
  uri: "images/cover.jpg",
  size,
  ...arrayBufferFileAccessors(readBytes),
})

describe("limitArchiveFileSize", () => {
  it("does not read a file that declares a size over the limit", async () => {
    const readBytes = vi.fn(() => Promise.resolve(new ArrayBuffer(11)))
    const file = limitArchiveFileSize(createFile({ size: 11, readBytes }), 10)

    await expect(file.arrayBuffer()).rejects.toThrow("over the limit")
    await expect(file.blob()).rejects.toThrow("over the limit")
    expect(readBytes).not.toHaveBeenCalled()
  })

  it("refuses a file of unknown size that turns out over the limit", async () => {
    const readBytes = () => Promise.resolve(new ArrayBuffer(11))
    const file = limitArchiveFileSize(createFile({ size: 0, readBytes }), 10)

    await expect(file.arrayBuffer()).rejects.toThrow("over the limit")
  })
})
