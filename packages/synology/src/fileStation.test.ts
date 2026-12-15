import { describe, expect, it, vi } from "vitest"
import { SynologyApiError } from "./dsm"
import {
  browseSynologyFileStationItems,
  buildSynologyFileStationGetInfoParams,
  buildSynologyFileStationListFolderParams,
  buildSynologyFileStationListSharesParams,
  buildSynologyFileStationLoginParams,
  getSynologyFileStationDownloadUrls,
  isSynologyFileStationNoSuchFileError,
  listAllSynologyFileStationFolderItems,
  mapSynologyFileStationItemToMetadata,
  parseSynologyFileStationGetInfoPayload,
  parseSynologyFileStationListPagePayload,
  type SynologyFileStationListPage,
} from "./fileStation"

const session = {
  auth: { baseUrl: "https://nas.example.com:5001" },
  sid: "dsm-session-id",
}

const time = {
  atime: 1370104559,
  crtime: 1370104559,
  ctime: 1370104559,
  mtime: 1369730925,
}

/** The answer of `list` in the File Station API guide. */
const GUIDE_LIST_ANSWER = {
  data: {
    files: [
      {
        additional: {
          real_path: "/volume1/video/1",
          size: 4096,
          time,
          type: "",
        },
        isdir: true,
        name: "1",
        path: "/video/1",
      },
      {
        additional: {
          real_path: "/volume1/video/2.txt",
          size: 12800,
          time,
          type: "TXT",
        },
        isdir: false,
        name: "2.txt",
        path: "/video/2.txt",
      },
    ],
    offset: 0,
    total: 2,
  },
  success: true,
}

/** The answer of `list_share` in the File Station API guide. */
const GUIDE_LIST_SHARE_ANSWER = {
  data: {
    offset: 0,
    shares: [
      {
        additional: { real_path: "/volume1/video", time },
        isdir: true,
        name: "video",
        path: "/video",
      },
      {
        additional: { real_path: "/volume1/photo", time },
        isdir: true,
        name: "photo",
        path: "/photo",
      },
    ],
    total: 2,
  },
  success: true,
}

const { mtime } = time

/** The items of `GUIDE_LIST_ANSWER` with the fields that oboku reads. */
const READ_FOLDER = {
  additional: { size: 4096, time: { mtime } },
  isdir: true,
  name: "1",
  path: "/video/1",
}
const READ_FILE = {
  additional: { size: 12800, time: { mtime } },
  isdir: false,
  name: "2.txt",
  path: "/video/2.txt",
}

const toFolder = (name: string) => ({
  isdir: true,
  name,
  path: `/books/${name}`,
})

describe("File Station requests", () => {
  it("signs in to the FileStation session", () => {
    const params = buildSynologyFileStationLoginParams({
      baseUrl: session.auth.baseUrl,
      password: "dsm-password",
      username: "reader",
    })

    expect(params.get("session")).toBe("FileStation")
  })

  it("lists the shared folders with their size and dates", () => {
    expect(
      Object.fromEntries(
        buildSynologyFileStationListSharesParams({ session, offset: 1000 }),
      ),
    ).toEqual({
      _sid: "dsm-session-id",
      additional: '["size","time"]',
      api: "SYNO.FileStation.List",
      limit: "1000",
      method: "list_share",
      offset: "1000",
      version: "2",
    })
  })

  it("lists a folder by its path, as a JSON string", () => {
    expect(
      buildSynologyFileStationListFolderParams({
        folderPath: "/books/Sci-fi",
        session,
      }).get("folder_path"),
    ).toBe('"/books/Sci-fi"')
  })

  it("reads one item by its path, in a JSON array", () => {
    const params = buildSynologyFileStationGetInfoParams({
      path: "/books/Dune.epub",
      session,
    })

    expect(params.get("method")).toBe("getinfo")
    expect(params.get("path")).toBe('["/books/Dune.epub"]')
  })

  it("downloads a file by its path from each API address, as an attachment", () => {
    const urls = getSynologyFileStationDownloadUrls({
      path: "/books/Dune.epub",
      session: { ...session, auth: { baseUrl: "https://nas.example.com/dsm" } },
    }).map((url) => new URL(url))

    expect(urls.map(({ pathname }) => pathname)).toEqual([
      "/dsm/webapi/entry.cgi",
      "/webapi/entry.cgi",
    ])
    expect(Object.fromEntries(urls[0]?.searchParams ?? [])).toEqual({
      _sid: "dsm-session-id",
      api: "SYNO.FileStation.Download",
      method: "download",
      mode: '"download"',
      path: '["/books/Dune.epub"]',
      version: "2",
    })
  })
})

describe("File Station answers", () => {
  it("reads the shared folders of the guide's list_share answer", () => {
    expect(
      parseSynologyFileStationListPagePayload(GUIDE_LIST_SHARE_ANSWER),
    ).toEqual({
      items: [
        {
          additional: { time: { mtime } },
          isdir: true,
          name: "video",
          path: "/video",
        },
        {
          additional: { time: { mtime } },
          isdir: true,
          name: "photo",
          path: "/photo",
        },
      ],
      total: 2,
    })
  })

  it("reads the items of the guide's list answer", () => {
    expect(parseSynologyFileStationListPagePayload(GUIDE_LIST_ANSWER)).toEqual({
      items: [READ_FOLDER, READ_FILE],
      total: 2,
    })
  })

  it("gives a file its path, size and modification date", () => {
    const [, file] = GUIDE_LIST_ANSWER.data.files

    expect(file && mapSynologyFileStationItemToMetadata(file)).toEqual({
      canDownload: true,
      modifiedAt: "2013-05-28T08:48:45.000Z",
      name: "2.txt",
      path: "/video/2.txt",
      size: 12800,
      type: "file",
    })
  })

  it("reads the item of a getinfo answer", () => {
    const [folder] = GUIDE_LIST_ANSWER.data.files

    expect(
      parseSynologyFileStationGetInfoPayload({
        data: { files: [folder] },
        success: true,
      }),
    ).toEqual(READ_FOLDER)
  })

  it.each([
    {
      answer: "an error code for the path",
      payload: {
        data: { files: [{ code: 408, name: "Dune.epub", path: "/Dune.epub" }] },
        success: true,
      },
    },
    {
      answer: "an error code for the request",
      payload: { error: { code: 408 }, success: false },
    },
  ])("fails with the code of a getinfo answer with $answer", ({ payload }) => {
    expect(() => parseSynologyFileStationGetInfoPayload(payload)).toThrow(
      new SynologyApiError(408),
    )
  })

  it.each([
    { error: new SynologyApiError(408), isNoSuchFile: true },
    { error: new SynologyApiError(407), isNoSuchFile: false },
    { error: new SynologyApiError(undefined), isNoSuchFile: false },
    { error: new Error("synology_request_failed:408"), isNoSuchFile: false },
  ])(
    "tells a path that does not exist from other failures: $error",
    ({ error, isNoSuchFile }) => {
      expect(isSynologyFileStationNoSuchFileError(error)).toBe(isNoSuchFile)
    },
  )
})

describe("listAllSynologyFileStationFolderItems", () => {
  it("reads every page of the folder", async () => {
    const firstPage = Array.from({ length: 1000 }, (_, index) =>
      toFolder(`${index}`),
    )
    const requestPage = vi.fn(async function answerPage(
      params: URLSearchParams,
    ): Promise<SynologyFileStationListPage> {
      return params.get("offset") === "0"
        ? { items: firstPage, total: 1001 }
        : { items: [toFolder("last")], total: 1001 }
    })

    const items = await listAllSynologyFileStationFolderItems({
      folderPath: "/books",
      requestPage,
      session,
    })

    expect(items).toHaveLength(1001)
    expect(
      requestPage.mock.calls.map(([params]) => params.get("offset")),
    ).toEqual(["0", "1000"])
  })

  it("leaves out the recycle bin and the folders DSM keeps for itself", async () => {
    const items = await listAllSynologyFileStationFolderItems({
      folderPath: "/books",
      requestPage: async function answerWithSystemFolders() {
        return {
          items: [
            toFolder("#recycle"),
            toFolder("@eaDir"),
            toFolder("Sci-fi"),
            { isdir: false, name: "@notes.epub", path: "/books/@notes.epub" },
          ],
        }
      },
      session,
    })

    expect(items.map(({ name }) => name)).toEqual(["Sci-fi", "@notes.epub"])
  })
})

describe("browseSynologyFileStationItems", () => {
  it("lists the shared folders without a folder path", async () => {
    const requestPage = vi.fn(async function answerShares(
      _params: URLSearchParams,
    ) {
      return parseSynologyFileStationListPagePayload(GUIDE_LIST_SHARE_ANSWER)
    })

    const items = await browseSynologyFileStationItems({ requestPage, session })

    expect(items).toEqual([
      { hasChildren: true, name: "video", path: "/video", type: "folder" },
      { hasChildren: true, name: "photo", path: "/photo", type: "folder" },
    ])
    expect(requestPage.mock.calls[0]?.[0].get("method")).toBe("list_share")
  })

  it("lists the items of a folder", async () => {
    const items = await browseSynologyFileStationItems({
      folderPath: "/video",
      requestPage: async function answerFolder() {
        return parseSynologyFileStationListPagePayload(GUIDE_LIST_ANSWER)
      },
      session,
    })

    expect(items).toEqual([
      { hasChildren: true, name: "1", path: "/video/1", type: "folder" },
      { hasChildren: false, name: "2.txt", path: "/video/2.txt", type: "file" },
    ])
  })
})
