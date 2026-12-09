import { buffer } from "node:stream/consumers"
import {
  KoofrApiError,
  type KoofrConnectorDocType,
  type LibrarySyncDocTypeFor,
  type LinkDocTypeForSource,
  ObokuErrorCode,
} from "@oboku/shared"
import type createNano from "nano"
import type { Mock } from "vitest"
import { isSignInRefused, toAnsweredStatus } from "../../http/answeredStatus.js"
import { SyncReport } from "../../library-sync/sync/SyncReport.js"
import { toSourceErrorCode } from "../toSourceErrorCode.js"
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

const createDb = (librarySyncs: ReadonlyArray<unknown> = []) =>
  ({
    get: async () => ({ _id: "settings", connectors: [connector] }),
    find: async () => ({ docs: librarySyncs, bookmark: "last-page" }),
    // Partial fake: the plugin reads the connector with `get` and the
    // library syncs with `find`.
  }) as unknown as createNano.DocumentScope<unknown>

const db = createDb()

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

const librarySync: LibrarySyncDocTypeFor<"koofr"> = {
  _id: "data-source",
  _rev: "1-data-source",
  rxdbMeta: { lwt: 0 },
  rx_model: "datasource",
  type: "koofr",
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: null,
  lastSyncedAt: null,
  syncStatus: null,
}

const syncLibrary = (data_v2: LibrarySyncDocTypeFor<"koofr">["data_v2"]) =>
  koofrSourcePlugin.sync({
    userName: "reader",
    dataSourceId: "data-source",
    providerCredentials,
    sourceType: "koofr",
    librarySync: { ...librarySync, data_v2 },
    syncReport: new SyncReport("data-source", "reader"),
    db,
  })

const toFile = (name: string, type: "file" | "dir", contentType = "") => ({
  name,
  type,
  modified,
  size: type === "dir" ? 0 : 1024,
  contentType,
  tags: {},
})

const toNdjson = (lines: ReadonlyArray<unknown>) =>
  lines.map((line) => JSON.stringify(line)).join("\n")

const DRIVE_MOUNT_ID = "4c1b5a3e-0000-4000-8000-000000000002"
const modifiedAt = "2026-01-01T00:00:00.000Z"

const places = [
  { id: MOUNT_ID, name: "Koofr", isPrimary: true },
  { id: DRIVE_MOUNT_ID, name: "Google Drive", isPrimary: false },
]

/**
 * Once `signal` aborts, the body errors with the signal's reason, as the body
 * of a fetch answer does.
 */
const toStalledListing = (signal: AbortSignal | undefined) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            `${toNdjson([{ type: "file", path: "/", file: toFile("", "dir") }])}\n`,
          ),
        )

        if (signal?.aborted) return controller.error(signal.reason)

        signal?.addEventListener("abort", function errorBodyOnAbort() {
          controller.error(signal.reason)
        })
      },
    }),
  )

/**
 * Answers each Koofr request by its operation, place and path, such as
 * `info <mountId> /Books`, so that requests sent in parallel get their answer
 * whatever their order.
 */
const serveKoofr = (
  fetchMock: Mock<typeof fetch>,
  responses: Record<string, (signal: AbortSignal | undefined) => Response>,
) =>
  fetchMock.mockImplementation(async function answerKoofrRequest(input, init) {
    const url = new URL(input instanceof Request ? input.url : input)
    const [, mountId, operation] =
      url.pathname.match(/mounts\/([^/]+)\/files\/(\w+)$/) ?? []
    const key = url.pathname.endsWith("/places")
      ? "places"
      : `${operation} ${mountId} ${url.searchParams.get("path")}`
    const respond = responses[key]

    if (!respond) throw new Error(`No Koofr answer for ${key}`)

    return respond(init?.signal ?? undefined)
  })

const toLinkData = (mountId: string, filePath: string) => ({
  connectorId: "connector",
  mountId,
  filePath,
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
      directives: [],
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

  it("reads the name of a place's root from its place, since Koofr gives it none", async () => {
    serveKoofr(fetchMock, {
      [`info ${DRIVE_MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      places: () => Response.json({ places }),
    })

    await expect(
      koofrSourcePlugin.getFolderMetadata({
        link: {
          ...bookLink,
          data: toLinkData(DRIVE_MOUNT_ID, "/"),
        },
        providerCredentials,
        db,
      }),
    ).resolves.toEqual({ name: "Google Drive", directives: [], modifiedAt })
  })

  it("gives a book's refresh the directives that every library sync of its connector stores for its file, and none of a file whose name differs by case only", async () => {
    serveKoofr(fetchMock, {
      [`info ${MOUNT_ID} /Books/Dune.epub`]: () =>
        Response.json(toFile("Dune.epub", "file", "application/epub+zip")),
      [`info ${MOUNT_ID} /books/dune.epub`]: () =>
        Response.json(toFile("Dune.epub", "file", "application/epub+zip")),
      [`info ${MOUNT_ID} /Books/DUNE.epub`]: () =>
        Response.json(toFile("DUNE.epub", "file", "application/epub+zip")),
    })
    const toLibrarySyncOf = (
      connectorId: string,
      path: string,
      directives: string[],
    ) => ({
      ...librarySync,
      data_v2: {
        connectorId,
        directives: [{ mountId: MOUNT_ID, path, directives }],
      },
    })

    const metadata = await koofrSourcePlugin.getFileMetadata({
      link: bookLink,
      providerCredentials,
      db: createDb([
        toLibrarySyncOf("connector", "/Books/Dune.epub", ["isbn~1588989865"]),
        toLibrarySyncOf("connector", "/books/dune.epub", ["tags~classic"]),
        toLibrarySyncOf("connector", "/Books/Emma.epub", ["ignore"]),
        toLibrarySyncOf("connector", "/Books/DUNE.epub", ["series"]),
        toLibrarySyncOf("other-connector", "/Books/Dune.epub", ["webtoon"]),
      ]),
    })

    expect(metadata.directives).toEqual(["isbn~1588989865", "tags~classic"])
  })

  it("dates a folder from its stored directives when they changed after the folder did", async () => {
    serveKoofr(fetchMock, {
      [`info ${MOUNT_ID} /Books`]: () => Response.json(toFile("Books", "dir")),
    })
    const directivesModifiedAt = "2026-02-01T00:00:00.000Z"

    await expect(
      koofrSourcePlugin.getFolderMetadata({
        link: { ...bookLink, data: toLinkData(MOUNT_ID, "/Books") },
        providerCredentials,
        db: createDb([
          {
            ...librarySync,
            data_v2: {
              connectorId: "connector",
              directives: [
                {
                  mountId: MOUNT_ID,
                  path: "/Books",
                  directives: ["series"],
                  modifiedAt: directivesModifiedAt,
                },
              ],
            },
          },
        ]),
      }),
    ).resolves.toEqual({
      name: "Books",
      directives: ["series"],
      modifiedAt: directivesModifiedAt,
    })
  })

  it("syncs every place of the account, named after the place, when Everything is on", async () => {
    serveKoofr(fetchMock, {
      places: () => Response.json({ places }),
      [`info ${MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`info ${DRIVE_MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`listrecursive ${MOUNT_ID} /`]: () =>
        new Response(
          toNdjson([
            { type: "file", path: "/", file: toFile("", "dir") },
            {
              type: "file",
              path: "/Dune.epub",
              file: toFile("Dune.epub", "file", "application/epub+zip"),
            },
          ]),
        ),
      [`listrecursive ${DRIVE_MOUNT_ID} /`]: () =>
        new Response(
          toNdjson([{ type: "file", path: "/", file: toFile("", "dir") }]),
        ),
    })

    const result = await syncLibrary({
      connectorId: "connector",
      everything: true,
    })

    expect(result).toEqual({
      items: [
        {
          type: "folder",
          name: "Koofr",
          modifiedAt,
          linkData: toLinkData(MOUNT_ID, "/"),
          items: [
            {
              type: "file",
              name: "Dune.epub",
              modifiedAt,
              linkData: toLinkData(MOUNT_ID, "/Dune.epub"),
            },
          ],
        },
        {
          type: "folder",
          name: "Google Drive",
          modifiedAt,
          linkData: toLinkData(DRIVE_MOUNT_ID, "/"),
          items: [],
        },
      ],
    })
  })

  it("fails a sync whose listing Koofr answers with no content, as an unknown source error", async () => {
    serveKoofr(fetchMock, {
      places: () => Response.json({ places }),
      [`info ${MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`info ${DRIVE_MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`listrecursive ${MOUNT_ID} /`]: () =>
        new Response(null, { status: 204 }),
      [`listrecursive ${DRIVE_MOUNT_ID} /`]: () =>
        new Response(
          toNdjson([{ type: "file", path: "/", file: toFile("", "dir") }]),
        ),
    })

    const error = await syncLibrary({
      connectorId: "connector",
      everything: true,
    }).catch((error: unknown) => error)

    expect(error).toBeInstanceOf(KoofrApiError)
    expect(toSourceErrorCode("koofr", error)).toBe(
      ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
    )
  })

  it("syncs each pick under the folders that lead to it, and everything under a picked folder", async () => {
    const seriesModified = Date.parse("2026-02-01T00:00:00.000Z")
    const duneModified = Date.parse("2026-03-01T00:00:00.000Z")
    serveKoofr(fetchMock, {
      places: () => Response.json({ places }),
      [`info ${MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`list ${MOUNT_ID} /`]: () =>
        Response.json({ files: [toFile("Books", "dir")] }),
      [`list ${MOUNT_ID} /Books`]: () =>
        Response.json({
          files: [
            { ...toFile("Series", "dir"), modified: seriesModified },
            {
              ...toFile("Dune.epub", "file", "application/epub+zip"),
              modified: duneModified,
            },
            toFile("Emma.epub", "file", "application/epub+zip"),
          ],
        }),
      [`listrecursive ${MOUNT_ID} /Books/Series`]: () =>
        new Response(
          toNdjson([
            { type: "file", path: "/", file: toFile("Series", "dir") },
            {
              type: "file",
              path: "/Emma.pdf",
              file: toFile("Emma.pdf", "file", "application/pdf"),
            },
            {
              type: "file",
              path: "/cover.jpg",
              file: toFile("cover.jpg", "file", "image/jpeg"),
            },
          ]),
        ),
    })

    const result = await syncLibrary({
      connectorId: "connector",
      items: [
        { mountId: MOUNT_ID, path: "/Books/Series", type: "folder" },
        { mountId: MOUNT_ID, path: "/Books/Series/Emma.pdf", type: "file" },
        { mountId: MOUNT_ID, path: "/Books/Dune.epub", type: "file" },
      ],
    })

    expect(result).toEqual({
      items: [
        {
          type: "folder",
          name: "Koofr",
          modifiedAt,
          linkData: toLinkData(MOUNT_ID, "/"),
          items: [
            {
              type: "folder",
              name: "Books",
              modifiedAt,
              linkData: toLinkData(MOUNT_ID, "/Books"),
              items: [
                {
                  type: "folder",
                  name: "Series",
                  modifiedAt: "2026-02-01T00:00:00.000Z",
                  linkData: toLinkData(MOUNT_ID, "/Books/Series"),
                  items: [
                    {
                      type: "file",
                      name: "Emma.pdf",
                      modifiedAt,
                      linkData: toLinkData(MOUNT_ID, "/Books/Series/Emma.pdf"),
                    },
                  ],
                },
                {
                  type: "file",
                  name: "Dune.epub",
                  modifiedAt: "2026-03-01T00:00:00.000Z",
                  linkData: toLinkData(MOUNT_ID, "/Books/Dune.epub"),
                },
              ],
            },
          ],
        },
      ],
    })
  })

  it("keeps on each book file the MD5 that Koofr gives its file, and none on a folder", async () => {
    serveKoofr(fetchMock, {
      places: () => Response.json({ places }),
      [`info ${MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`list ${MOUNT_ID} /`]: () =>
        Response.json({ files: [toFile("Books", "dir")] }),
      [`list ${MOUNT_ID} /Books`]: () =>
        Response.json({
          files: [
            toFile("Series", "dir"),
            {
              ...toFile("Dune.epub", "file", "application/epub+zip"),
              hash: "md5-of-dune",
            },
          ],
        }),
      [`listrecursive ${MOUNT_ID} /Books/Series`]: () =>
        new Response(
          toNdjson([
            { type: "file", path: "/", file: toFile("Series", "dir") },
            {
              type: "file",
              path: "/Emma.pdf",
              file: {
                ...toFile("Emma.pdf", "file", "application/pdf"),
                hash: "md5-of-emma",
              },
            },
          ]),
        ),
    })

    const result = await syncLibrary({
      connectorId: "connector",
      items: [
        { mountId: MOUNT_ID, path: "/Books/Series", type: "folder" },
        { mountId: MOUNT_ID, path: "/Books/Dune.epub", type: "file" },
      ],
    })
    const books = result.items[0]?.items?.[0]
    const series = books?.items?.[0]

    expect(books?.items?.[1]?.linkData).toEqual({
      ...toLinkData(MOUNT_ID, "/Books/Dune.epub"),
      hash: "md5-of-dune",
    })
    expect(series?.items?.[0]?.linkData).toEqual({
      ...toLinkData(MOUNT_ID, "/Books/Series/Emma.pdf"),
      hash: "md5-of-emma",
    })
    expect(books?.linkData).not.toHaveProperty("hash")
    expect(series?.linkData).not.toHaveProperty("hash")
  })

  it("reports the MD5 of a file that Koofr gives none as absent, so its book file drops a stale one", async () => {
    serveKoofr(fetchMock, {
      places: () => Response.json({ places }),
      [`info ${MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`list ${MOUNT_ID} /`]: () =>
        Response.json({
          files: [toFile("Dune.epub", "file", "application/epub+zip")],
        }),
    })

    const result = await syncLibrary({
      connectorId: "connector",
      items: [{ mountId: MOUNT_ID, path: "/Dune.epub", type: "file" }],
    })
    const duneLinkData = result.items[0]?.items?.[0]?.linkData

    expect(duneLinkData).toHaveProperty("hash")
    expect(duneLinkData).toMatchObject({ hash: undefined })
  })

  it("leaves out a pick that Koofr no longer finds, and the folders that held only it", async () => {
    serveKoofr(fetchMock, {
      places: () => Response.json({ places }),
      [`info ${MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`list ${MOUNT_ID} /`]: () =>
        Response.json({ files: [toFile("Books", "dir")] }),
      [`list ${MOUNT_ID} /Books`]: () => Response.json({ files: [] }),
    })

    const result = await syncLibrary({
      connectorId: "connector",
      items: [{ mountId: MOUNT_ID, path: "/Books/Gone", type: "folder" }],
    })

    expect(result.items).toEqual([])
  })

  it("finds a pick whose parent folder was renamed by case only, and spells it as Koofr now does", async () => {
    serveKoofr(fetchMock, {
      places: () => Response.json({ places }),
      [`info ${MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`list ${MOUNT_ID} /`]: () =>
        Response.json({ files: [toFile("books", "dir")] }),
      [`list ${MOUNT_ID} /books`]: () =>
        Response.json({
          files: [toFile("Dune.epub", "file", "application/epub+zip")],
        }),
    })

    const result = await syncLibrary({
      connectorId: "connector",
      items: [{ mountId: MOUNT_ID, path: "/Books/Dune.epub", type: "file" }],
    })

    expect(result.items).toMatchObject([
      {
        name: "Koofr",
        items: [
          {
            name: "books",
            linkData: { filePath: "/books" },
            items: [{ linkData: { filePath: "/books/Dune.epub" } }],
          },
        ],
      },
    ])
  })

  it("leaves out the picks of a folder that Koofr no longer lists", async () => {
    serveKoofr(fetchMock, {
      places: () => Response.json({ places }),
      [`info ${MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`list ${MOUNT_ID} /`]: () =>
        Response.json({ files: [toFile("Books", "dir")] }),
      [`list ${MOUNT_ID} /Books`]: () =>
        Response.json(
          { error: { code: "NotFound", message: "File not found" } },
          { status: 404 },
        ),
    })

    const result = await syncLibrary({
      connectorId: "connector",
      items: [{ mountId: MOUNT_ID, path: "/Books/Dune.epub", type: "file" }],
    })

    expect(result.items).toEqual([])
  })

  it("fails a sync when Koofr fails for another reason than a missing item", async () => {
    serveKoofr(fetchMock, {
      places: () => Response.json({ places }),
      [`info ${MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`list ${MOUNT_ID} /`]: () => new Response(null, { status: 503 }),
    })

    const error = await syncLibrary({
      connectorId: "connector",
      items: [{ mountId: MOUNT_ID, path: "/Books", type: "folder" }],
    }).catch((error: unknown) => error)

    expect(toAnsweredStatus(error)).toBe(503)
  })

  it("fails a sync when Koofr cannot list part of a picked folder", async () => {
    serveKoofr(fetchMock, {
      places: () => Response.json({ places }),
      [`info ${MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`list ${MOUNT_ID} /`]: () =>
        Response.json({ files: [toFile("Books", "dir")] }),
      [`listrecursive ${MOUNT_ID} /Books`]: () =>
        new Response(
          toNdjson([
            { type: "file", path: "/", file: toFile("Books", "dir") },
            {
              type: "error",
              path: "/Locked",
              error: { code: "Forbidden", message: "Access denied" },
            },
          ]),
        ),
    })

    await expect(
      syncLibrary({
        connectorId: "connector",
        items: [{ mountId: MOUNT_ID, path: "/Books", type: "folder" }],
      }),
    ).rejects.toThrow("Access denied")
  })

  it("stops the other listings of a sync once one of them fails", async () => {
    const primaryPlaceListingBreak = new AbortController()
    const brokenOff = new Error("Koofr's answer broke off")
    const onDriveListingAborted = vi.fn()

    serveKoofr(fetchMock, {
      places: () => Response.json({ places }),
      [`info ${MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`info ${DRIVE_MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`listrecursive ${MOUNT_ID} /`]: () =>
        toStalledListing(primaryPlaceListingBreak.signal),
      [`listrecursive ${DRIVE_MOUNT_ID} /`]:
        function breakPrimaryPlaceListingOff(signal) {
          signal?.addEventListener("abort", onDriveListingAborted)
          primaryPlaceListingBreak.abort(brokenOff)

          return toStalledListing(signal)
        },
    })

    await expect(
      syncLibrary({ connectorId: "connector", everything: true }),
    ).rejects.toBe(brokenOff)
    expect(onDriveListingAborted).toHaveBeenCalledOnce()
  })

  it("fails a sync whose listing Koofr never finishes, once the listing deadline passes", async () => {
    const deadline = new AbortController()
    const timeout = new DOMException("The listing timed out", "TimeoutError")

    vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal)
    serveKoofr(fetchMock, {
      places: () => Response.json({ places }),
      [`info ${MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`list ${MOUNT_ID} /`]: () =>
        Response.json({ files: [toFile("Books", "dir")] }),
      [`listrecursive ${MOUNT_ID} /Books`]: function passDeadlineWhileStalled(
        signal,
      ) {
        const stalledListing = toStalledListing(signal)

        deadline.abort(timeout)

        return stalledListing
      },
    })

    await expect(
      syncLibrary({
        connectorId: "connector",
        items: [{ mountId: MOUNT_ID, path: "/Books", type: "folder" }],
      }),
    ).rejects.toBe(timeout)
    expect(
      fetchMock.mock.calls.map(([, init]) => init?.signal?.aborted),
    ).toEqual([true, true, true, true])
  })

  it("gives each item the directives that the library sync stores for it and the date they changed, whatever the case of its path", async () => {
    serveKoofr(fetchMock, {
      places: () => Response.json({ places }),
      [`info ${MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`list ${MOUNT_ID} /`]: () =>
        Response.json({ files: [toFile("Books", "dir")] }),
      [`listrecursive ${MOUNT_ID} /Books`]: () =>
        new Response(
          toNdjson([
            { type: "file", path: "/", file: toFile("Books", "dir") },
            { type: "file", path: "/Dune", file: toFile("Dune", "dir") },
          ]),
        ),
    })

    const result = await syncLibrary({
      connectorId: "connector",
      items: [{ mountId: MOUNT_ID, path: "/Books", type: "folder" }],
      directives: [
        {
          mountId: MOUNT_ID,
          path: "/books",
          directives: ["no_collection"],
          modifiedAt: "2026-02-01T00:00:00.000Z",
        },
      ],
    })

    expect(result.items).toMatchObject([
      {
        name: "Koofr",
        modifiedAt,
        items: [
          {
            name: "Books",
            directives: ["no_collection"],
            modifiedAt: "2026-02-01T00:00:00.000Z",
            items: [{ name: "Dune" }],
          },
        ],
      },
    ])
    expect(result.items[0]).not.toHaveProperty("directives")
    expect(result.items[0]?.items?.[0]?.items?.[0]).not.toHaveProperty(
      "directives",
    )
  })

  it("gives a stored directive only to the item of its exact path when two names differ by case only", async () => {
    serveKoofr(fetchMock, {
      places: () => Response.json({ places }),
      [`info ${MOUNT_ID} /`]: () => Response.json(toFile("", "dir")),
      [`listrecursive ${MOUNT_ID} /`]: () =>
        new Response(
          toNdjson([
            { type: "file", path: "/", file: toFile("", "dir") },
            { type: "file", path: "/Books", file: toFile("Books", "dir") },
            { type: "file", path: "/books", file: toFile("books", "dir") },
          ]),
        ),
    })

    const result = await syncLibrary({
      connectorId: "connector",
      items: [{ mountId: MOUNT_ID, path: "/", type: "folder" }],
      directives: [
        { mountId: MOUNT_ID, path: "/Books", directives: ["no_collection"] },
      ],
    })

    expect(result.items[0]?.items).toMatchObject([
      { name: "Books", directives: ["no_collection"] },
      { name: "books" },
    ])
    expect(result.items[0]?.items?.[1]).not.toHaveProperty("directives")
  })

  it("fails a sync that has neither Everything nor a pick", async () => {
    await expect(syncLibrary({ connectorId: "connector" })).rejects.toThrow(
      "The Koofr library sync has no item to sync",
    )
  })
})
