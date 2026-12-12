import type { Mock } from "vitest"
import { buildDriveItemUrl, ObokuErrorCode } from "@oboku/shared"
import { readSourceErrorCode } from "../plugins/toSourceErrorCode.fixture.js"
import { downloadOneDriveDriveItem, getOneDriveDriveItem } from "./graph.js"

const DOWNLOADABLE_ITEM = {
  "@microsoft.graph.downloadUrl": "https://download.example/book.epub",
  name: "Book.epub",
}

describe("OneDrive Graph helpers", () => {
  const originalFetch = global.fetch
  let fetchMock: Mock

  beforeEach(() => {
    fetchMock = vi.fn()
    global.fetch = fetchMock
  })

  afterEach(() => {
    global.fetch = originalFetch
    vi.resetAllMocks()
  })

  it("retrieves OneDrive drive item metadata from Microsoft Graph", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          "@microsoft.graph.downloadUrl": "https://download.example/book.epub",
          file: { mimeType: "application/epub+zip" },
          lastModifiedDateTime: "2026-04-12T08:00:00.000Z",
          name: "Book.epub",
          size: 42,
        }),
        {
          headers: {
            "Content-Type": "application/json",
          },
          status: 200,
        },
      ),
    )

    await expect(
      getOneDriveDriveItem({
        accessToken: "graph-token",
        driveId: "drive-id",
        fileId: "file-id",
      }),
    ).resolves.toEqual({
      "@microsoft.graph.downloadUrl": "https://download.example/book.epub",
      file: { mimeType: "application/epub+zip" },
      lastModifiedDateTime: "2026-04-12T08:00:00.000Z",
      name: "Book.epub",
      size: 42,
    })

    expect(global.fetch).toHaveBeenCalledWith(
      buildDriveItemUrl("drive-id", "file-id"),
      {
        headers: {
          Authorization: "Bearer graph-token",
        },
      },
    )
  })

  it("downloads the pre-authenticated stream returned by Microsoft Graph", async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2, 3]))
        controller.close()
      },
    })

    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            "@microsoft.graph.downloadUrl":
              "https://download.example/book.epub",
            name: "Book.epub",
          }),
          {
            headers: {
              "Content-Type": "application/json",
            },
            status: 200,
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(stream, {
          status: 200,
        }),
      )

    const result = await downloadOneDriveDriveItem({
      accessToken: "graph-token",
      driveId: "drive-id",
      fileId: "file-id",
    })

    expect(result.item.name).toBe("Book.epub")
    expect(global.fetch).toHaveBeenNthCalledWith(
      1,
      buildDriveItemUrl("drive-id", "file-id"),
      {
        headers: {
          Authorization: "Bearer graph-token",
        },
      },
    )
    expect(global.fetch).toHaveBeenNthCalledWith(
      2,
      "https://download.example/book.epub",
    )
  })

  it.each([
    {
      failure: "an item request OneDrive refuses",
      answerItemRequest: async () =>
        new Response(
          JSON.stringify({ error: { message: "Access token has expired" } }),
          { status: 401 },
        ),
      expected: ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED,
    },
    {
      failure: "an item answer that is not JSON",
      answerItemRequest: async () => new Response("<html></html>"),
      expected: ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
    },
    {
      failure: "OneDrive out of reach",
      answerItemRequest: async () => {
        throw new TypeError("fetch failed", {
          cause: new Error("getaddrinfo ENOTFOUND graph.microsoft.com"),
        })
      },
      expected: ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
    },
  ])(
    "reads $failure as a failure of OneDrive",
    async ({ answerItemRequest, expected }) => {
      fetchMock.mockImplementationOnce(answerItemRequest)

      const reading = getOneDriveDriveItem({
        accessToken: "graph-token",
        driveId: "drive-id",
        fileId: "file-id",
      })

      await expect(readSourceErrorCode("one-drive", reading)).resolves.toBe(
        expected,
      )
    },
  )

  it.each([
    {
      failure: "an item without a download address",
      item: { name: "Book.epub" },
      download: new Response(null),
      expected: ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
    },
    {
      failure: "a download without a body",
      item: DOWNLOADABLE_ITEM,
      download: new Response(null),
      expected: ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
    },
    {
      failure: "a download that is not found",
      item: DOWNLOADABLE_ITEM,
      download: new Response(null, { status: 404 }),
      expected: ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
    },
    {
      failure: "a refused download",
      item: DOWNLOADABLE_ITEM,
      download: new Response(null, { status: 403 }),
      expected: ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED,
    },
    {
      failure: "a download that fails on OneDrive",
      item: DOWNLOADABLE_ITEM,
      download: new Response(null, { status: 500 }),
      expected: ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
    },
  ])(
    "reads $failure as a failure of OneDrive",
    async ({ item, download, expected }) => {
      fetchMock
        .mockResolvedValueOnce(new Response(JSON.stringify(item)))
        .mockResolvedValueOnce(download)

      const downloading = downloadOneDriveDriveItem({
        accessToken: "graph-token",
        driveId: "drive-id",
        fileId: "file-id",
      })

      await expect(readSourceErrorCode("one-drive", downloading)).resolves.toBe(
        expected,
      )
    },
  )
})
