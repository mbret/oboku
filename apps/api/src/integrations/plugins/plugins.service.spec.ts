import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { Readable } from "node:stream"
import type { LinkDocType } from "@oboku/shared"
import { PluginsService } from "./plugins.service.js"
import { FileDownloadSizeLimitExceededError } from "./sourceFile.js"

describe("PluginsService downloadLinkToTmp", () => {
  const createdDirectories: string[] = []

  afterEach(async () => {
    await Promise.all(
      createdDirectories
        .splice(0)
        .map((directory) =>
          fs.promises.rm(directory, { recursive: true, force: true }),
        ),
    )
  })

  const link: LinkDocType = {
    _id: "link-1",
    _rev: "1-a",
    rxdbMeta: { lwt: 0 },
    type: "URI",
    data: { url: "https://example.com/book.epub" },
    book: "book-1",
    rx_model: "link",
    modifiedAt: null,
    createdAt: "1970-01-01T00:00:00.000Z",
  }

  const createService = async () => {
    const tmpDirBooks = await fs.promises.mkdtemp(
      path.join(os.tmpdir(), "oboku-plugins-service-"),
    )

    createdDirectories.push(tmpDirBooks)

    const service = new PluginsService({ TMP_DIR_BOOKS: tmpDirBooks })

    return { service, tmpDirBooks }
  }

  const mockDownloadStream = (service: PluginsService, chunks: Buffer[]) => {
    vi.spyOn(service, "download").mockResolvedValue({
      stream: Readable.from(chunks),
    })
  }

  it("writes the downloaded stream to a tmp file when under the size limit", async () => {
    const { service, tmpDirBooks } = await createService()

    mockDownloadStream(service, [Buffer.alloc(1024, 1), Buffer.alloc(1024, 2)])

    const { filepath } = await service.downloadLinkToTmp({
      link,
      providerCredentials: {},
      maxSizeBytes: 4096,
    })

    expect(path.dirname(filepath)).toBe(tmpDirBooks)
    expect((await fs.promises.stat(filepath)).size).toBe(2048)
  })

  it("aborts the download and removes the partial file when the stream exceeds the size limit", async () => {
    const { service, tmpDirBooks } = await createService()

    mockDownloadStream(service, [Buffer.alloc(1024, 1), Buffer.alloc(1024, 2)])

    await expect(
      service.downloadLinkToTmp({
        link,
        providerCredentials: {},
        maxSizeBytes: 1500,
      }),
    ).rejects.toBeInstanceOf(FileDownloadSizeLimitExceededError)

    expect(await fs.promises.readdir(tmpDirBooks)).toEqual([])
  })

  it("gives each download its own file in the tmp folder", async () => {
    const { service, tmpDirBooks } = await createService()
    const downloadToTmp = () => {
      mockDownloadStream(service, [Buffer.alloc(1)])

      return service.downloadLinkToTmp({
        link,
        providerCredentials: {},
        maxSizeBytes: 4096,
      })
    }

    const first = await downloadToTmp()
    const second = await downloadToTmp()

    expect(first.filepath).not.toBe(second.filepath)
    expect(path.dirname(first.filepath)).toBe(tmpDirBooks)
    expect(path.dirname(second.filepath)).toBe(tmpDirBooks)
  })
})
