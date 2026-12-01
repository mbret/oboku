import { buffer } from "node:stream/consumers"
import type { KoofrConnectorDocType, LinkDocTypeForSource } from "@oboku/shared"
import type createNano from "nano"
import type { Mock } from "vitest"
import { isSignInRefused, toAnsweredStatus } from "../../http/answeredStatus.js"
import { sourcePlugin as koofrSourcePlugin } from "./index.js"

const MOUNT_ID = "4c1b5a3e-0000-4000-8000-000000000001"
const providerCredentials = { password: "koofr-app-password" }
const expectedAuthorization = `Basic ${Buffer.from("reader@example.com:koofr-app-password").toString("base64")}`
const modified = Date.parse("2026-01-01T00:00:00.000Z")

const connector: KoofrConnectorDocType = {
  id: "connector",
  type: "koofr",
  username: "reader@example.com",
  passwordAsSecretId: "password-secret",
}

const db = {
  get: async () => ({ _id: "settings", connectors: [connector] }),
  // Partial fake: getConnectorById only needs `get`.
} as unknown as createNano.DocumentScope<unknown>

const bookLink: LinkDocTypeForSource<"koofr"> = {
  _id: "link",
  _rev: "1-link",
  rxdbMeta: { lwt: 0 },
  rx_model: "link",
  type: "koofr",
  book: "book",
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: null,
  data: {
    connectorId: "connector",
    mountId: MOUNT_ID,
    filePath: "/Books/Dune.epub",
  },
}

const toFile = (name: string, type: "file" | "dir", contentType = "") => ({
  name,
  type,
  modified,
  size: type === "dir" ? 0 : 1024,
  contentType,
  tags: {},
})

describe("Koofr source plugin", () => {
  const originalFetch = global.fetch
  let fetchMock: Mock<typeof fetch>

  beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>()
    global.fetch = fetchMock
  })

  afterEach(() => {
    global.fetch = originalFetch
    vi.resetAllMocks()
  })

  it("reads a book's metadata from Koofr with the connector's email and app password", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(toFile("Dune.epub", "file", "application/epub+zip")),
    )

    await expect(
      koofrSourcePlugin.getFileMetadata({
        link: bookLink,
        providerCredentials,
        db,
      }),
    ).resolves.toEqual({
      name: "Dune.epub",
      canDownload: true,
      contentType: "application/epub+zip",
      modifiedAt: "2026-01-01T00:00:00.000Z",
      bookMetadata: { size: "1024", contentType: "application/epub+zip" },
    })
    expect(fetchMock).toHaveBeenCalledWith(
      `https://app.koofr.net/api/v2.1/mounts/${MOUNT_ID}/files/info?path=%2FBooks%2FDune.epub`,
      { headers: { Authorization: expectedAuthorization } },
    )
  })

  it("streams a book with the size Koofr states", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("epub content", {
        headers: { "Content-Length": "12" },
      }),
    )

    const { stream, size } = await koofrSourcePlugin.download(
      bookLink,
      providerCredentials,
      db,
    )

    expect(size).toBe(12)
    expect((await buffer(stream)).toString()).toBe("epub content")
    expect(fetchMock).toHaveBeenCalledWith(
      `https://app.koofr.net/content/api/v2.1/mounts/${MOUNT_ID}/files/get?path=%2FBooks%2FDune.epub`,
      { headers: { Authorization: expectedAuthorization } },
    )
  })

  it("fails a download with the status Koofr answered, so the API maps it", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        {
          error: { code: "NotFound", message: "File not found" },
          requestId: "request",
        },
        { status: 404 },
      ),
    )

    const error = await koofrSourcePlugin
      .download(bookLink, providerCredentials, db)
      .catch((error: unknown) => error)

    expect(toAnsweredStatus(error)).toBe(404)
  })

  it("reports a refused app password as a refused sign-in", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }))

    const error = await koofrSourcePlugin
      .getFileMetadata({ link: bookLink, providerCredentials, db })
      .catch((error: unknown) => error)

    expect(isSignInRefused(error)).toBe(true)
  })
})
