import {
  type LibrarySyncDocTypeFor,
  type LinkDocTypeForSource,
  ObokuErrorCode,
} from "@oboku/shared"
import type createNano from "nano"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest"
import { SyncReport } from "../../library-sync/sync/SyncReport.js"
import { readSourceErrorCode } from "../plugins/throwSourceError.fixture.js"
import { sourcePlugin as dropboxSourcePlugin } from "./index.js"

const providerCredentials = {
  accessToken: "dropbox-access-token",
  accessTokenExpiresAt: "2026-12-31T00:00:00.000Z",
  clientId: "dropbox-client-id",
  codeVerifier: "dropbox-code-verifier",
}

const bookLink: LinkDocTypeForSource<"dropbox"> = {
  _id: "link",
  _rev: "1-link",
  rxdbMeta: { lwt: 0 },
  rx_model: "link",
  type: "dropbox",
  book: "book",
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: null,
  data: { fileId: "id:dune" },
}

const librarySync: LibrarySyncDocTypeFor<"dropbox"> = {
  _id: "data-source",
  _rev: "1-data-source",
  rxdbMeta: { lwt: 0 },
  rx_model: "datasource",
  type: "dropbox",
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: null,
  lastSyncedAt: null,
  syncStatus: null,
}

const SERVER_MODIFIED = "2026-01-01T00:00:00Z"

const file = (id: string, pathDisplay: string) => ({
  ".tag": "file",
  id,
  name: pathDisplay.slice(pathDisplay.lastIndexOf("/") + 1),
  path_lower: pathDisplay.toLowerCase(),
  path_display: pathDisplay,
  server_modified: SERVER_MODIFIED,
  client_modified: SERVER_MODIFIED,
  rev: "1",
  size: 1,
})

const folder = (id: string, pathDisplay: string) => ({
  ".tag": "folder",
  id,
  name: pathDisplay.slice(pathDisplay.lastIndexOf("/") + 1),
  path_lower: pathDisplay.toLowerCase(),
  path_display: pathDisplay,
})

const BOOKS = folder("id:books", "/Books")
const SCI_FI = folder("id:sci-fi", "/Books/Sci-Fi")
const PHOTOS = folder("id:photos", "/Photos")
const DUNE = file("id:dune", "/Books/Dune.epub")
const NOTES = file("id:notes", "/Books/notes.docx")
const FOUNDATION = file("id:foundation", "/Books/Sci-Fi/Foundation.epub")
const HOLIDAY = file("id:holiday", "/Photos/holiday.jpg")

const ITEMS_BY_ID: Record<string, ReturnType<typeof file | typeof folder>> = {
  "id:books": BOOKS,
  "id:sci-fi": SCI_FI,
  "id:dune": DUNE,
}

/** The pages of each folder, by the path that `files/list_folder` takes. */
const PAGES_BY_FOLDER: Record<string, unknown[][]> = {
  "": [[BOOKS, PHOTOS], [{ ".tag": "deleted", name: "Old" }]],
  "id:books": [[DUNE, NOTES], [SCI_FI]],
  "id:sci-fi": [[FOUNDATION]],
  "id:photos": [[HOLIDAY]],
}

const answerJson = (body: unknown) =>
  new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
  })

const toPageAnswer = (folderPath: string, pageIndex: number) => {
  const pages = PAGES_BY_FOLDER[folderPath] ?? [[]]
  const hasMore = pageIndex < pages.length - 1

  return answerJson({
    entries: pages[pageIndex],
    cursor: JSON.stringify({ folderPath, pageIndex: pageIndex + 1 }),
    has_more: hasMore,
  })
}

/** Answers the requests of a sync as a Dropbox with `PAGES_BY_FOLDER`. */
const answerAsDropbox: typeof fetch = async (input, init) => {
  const endpoint = new URL(String(input)).pathname
  const arg = JSON.parse(String(init?.body))

  if (endpoint === "/2/files/get_metadata")
    return answerJson(ITEMS_BY_ID[arg.path])

  if (endpoint === "/2/files/list_folder") return toPageAnswer(arg.path, 0)

  if (endpoint === "/2/files/list_folder/continue") {
    const { folderPath, pageIndex } = JSON.parse(arg.cursor)

    return toPageAnswer(folderPath, pageIndex)
  }

  throw new Error(`No fake answer for ${endpoint}`)
}

const answerDropboxError = (status: number, errorSummary: string) =>
  new Response(JSON.stringify({ error_summary: errorSummary, error: {} }), {
    status,
    headers: { "Content-Type": "application/json" },
  })

describe("Dropbox source plugin", () => {
  let fetchMock: Mock<typeof fetch>

  beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>()
    vi.stubGlobal("fetch", fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    {
      failure: "a path Dropbox does not find",
      answerRequest: async () => answerDropboxError(409, "path/not_found/.."),
      code: ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
    },
    {
      failure: "any other conflict of Dropbox",
      answerRequest: async () => answerDropboxError(409, "path/not_file/.."),
      code: ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
    },
    {
      failure: "an access token Dropbox refuses",
      answerRequest: async () =>
        answerDropboxError(401, "expired_access_token/.."),
      code: ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED,
    },
    {
      failure: "a rate limit of Dropbox",
      answerRequest: async () =>
        answerDropboxError(429, "too_many_requests/.."),
      code: ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED,
    },
    {
      failure: "Dropbox out of reach",
      answerRequest: async () => {
        throw new TypeError("fetch failed", {
          cause: new Error("getaddrinfo ENOTFOUND api.dropboxapi.com"),
        })
      },
      code: ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
    },
    {
      failure: "a request that fetch refuses to send, as oboku's own",
      answerRequest: async () => {
        throw new TypeError("Invalid header value")
      },
      code: undefined,
    },
  ])(
    "reads $failure from a request for a file's metadata",
    async ({ answerRequest, code }) => {
      fetchMock.mockImplementation(answerRequest)

      const reading = dropboxSourcePlugin.getFileMetadata({
        link: bookLink,
        providerCredentials,
      })

      await expect(readSourceErrorCode("dropbox", reading)).resolves.toBe(code)
    },
  )

  const syncLibrary = (data_v2: LibrarySyncDocTypeFor<"dropbox">["data_v2"]) =>
    dropboxSourcePlugin.sync({
      userName: "reader",
      dataSourceId: "data-source",
      providerCredentials,
      sourceType: "dropbox",
      librarySync: { ...librarySync, data_v2 },
      syncReport: new SyncReport("data-source", "reader"),
      // Partial fake: the Dropbox sync never reads the user database.
      db: {} as createNano.DocumentScope<unknown>,
    })

  it("syncs every folder at the top of the Dropbox for Everything, without the folders that hold no book", async () => {
    fetchMock.mockImplementation(answerAsDropbox)

    const { items } = await syncLibrary({
      everything: true,
      items: ["id:dune"],
    })

    expect(items).toEqual([
      {
        type: "folder",
        name: "Books",
        linkData: { fileId: "id:books" },
        modifiedAt: expect.any(String),
        items: [
          {
            type: "file",
            name: "Dune.epub",
            linkData: { fileId: "id:dune" },
            modifiedAt: SERVER_MODIFIED,
          },
          expect.objectContaining({
            name: "Sci-Fi",
            items: [expect.objectContaining({ name: "Foundation.epub" })],
          }),
        ],
      },
    ])
  })

  it("syncs each pick once, with a pick inside a picked folder only in that folder", async () => {
    fetchMock.mockImplementation(answerAsDropbox)

    const { items } = await syncLibrary({
      items: ["id:dune", "id:books", "id:sci-fi"],
    })

    expect(items).toEqual([
      expect.objectContaining({
        name: "Books",
        items: [
          expect.objectContaining({ name: "Dune.epub" }),
          expect.objectContaining({ name: "Sci-Fi" }),
        ],
      }),
    ])
  })

  it("refuses a library sync without Everything or a pick", async () => {
    await expect(syncLibrary({ everything: false, items: [] })).rejects.toThrow(
      "The Dropbox library sync has no item to sync",
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("reads a download of a path Dropbox does not find as not found", async () => {
    fetchMock.mockResolvedValue(answerDropboxError(409, "path/not_found/.."))

    const downloading = dropboxSourcePlugin.download(
      bookLink,
      providerCredentials,
    )

    await expect(readSourceErrorCode("dropbox", downloading)).resolves.toBe(
      ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
    )
  })
})
