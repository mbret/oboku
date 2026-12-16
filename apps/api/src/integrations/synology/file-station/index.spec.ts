import type { ServerResponse } from "node:http"
import type {
  LibrarySyncDocTypeFor,
  LinkDocTypeForSource,
  SynologyFileStationConnectorDocType,
} from "@oboku/shared"
import type createNano from "nano"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { toRemoteRequestKind } from "../../../http/remoteRequestError.js"
import { setPrivateNetworkRequestsAllowed } from "../../../http/userAddressAgents.js"
import { SyncReport } from "../../../library-sync/sync/SyncReport.js"
import {
  answerJson,
  type DsmParams,
  startNas,
} from "../common/synologyRoutes.fixture.js"
import type { SynchronizeAbleItem } from "../../plugins/types.js"
import { sourcePlugin } from "./index.js"

const MODIFIED_AT = "2026-01-01T00:00:00.000Z"
const MODIFIED_AT_SECONDS = Date.parse(MODIFIED_AT) / 1000
const DUNE_SIZE = 1024

type NasItem = {
  isdir: boolean
  name: string
  path: string
  additional: { size: number; time: { mtime: number } }
}

const toNasItem = (path: string, isdir = false): NasItem => ({
  isdir,
  name: path.slice(path.lastIndexOf("/") + 1),
  path,
  additional: {
    size: isdir ? 0 : DUNE_SIZE,
    time: { mtime: MODIFIED_AT_SECONDS },
  },
})

/** The items of each folder of the NAS, by the path of the folder. */
const NAS_FOLDERS: Record<string, ReadonlyArray<NasItem>> = {
  "/books": [
    toNasItem("/books/Dune.epub"),
    toNasItem("/books/notes.docx"),
    toNasItem("/books/Empty", true),
    toNasItem("/books/@eaDir", true),
    toNasItem("/books/Sci-Fi", true),
  ],
  "/books/Empty": [],
  "/books/Sci-Fi": [toNasItem("/books/Sci-Fi/Foundation.epub")],
  "/books/@eaDir": [toNasItem("/books/@eaDir/Dune.epub")],
}

const NAS_SHARES = [toNasItem("/books", true)]

const NAS_ITEMS = [...NAS_SHARES, ...Object.values(NAS_FOLDERS).flat()]

const NO_SUCH_FILE = 408
const OPERATION_NOT_PERMITTED = 407
const UNREADABLE_PATH = "/private/Dune.epub"

function answerAsFileStation(params: DsmParams, response: ServerResponse) {
  if (params.api === "SYNO.API.Auth") {
    answerJson(response, { success: true, data: { sid: "dsm-session-id" } })

    return
  }

  if (params.method === "getinfo") {
    const [path] = JSON.parse(params.path ?? "[]")
    const item = NAS_ITEMS.find((candidate) => candidate.path === path)
    const code =
      path === UNREADABLE_PATH ? OPERATION_NOT_PERMITTED : NO_SUCH_FILE

    answerJson(response, {
      success: true,
      data: { files: [item ?? { code, path }] },
    })

    return
  }

  if (params.method === "list_share") {
    answerJson(response, {
      success: true,
      data: { shares: NAS_SHARES, offset: 0, total: NAS_SHARES.length },
    })

    return
  }

  const files = NAS_FOLDERS[JSON.parse(params.folder_path ?? '""')] ?? []

  answerJson(response, {
    success: true,
    data: { files, offset: 0, total: files.length },
  })
}

const toLink = (
  id: string,
  filePath: string,
): LinkDocTypeForSource<"synology-file-station"> => ({
  _id: id,
  _rev: "1-link",
  rxdbMeta: { lwt: 0 },
  rx_model: "link",
  type: "synology-file-station",
  book: `book-of-${id}`,
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: null,
  data: {
    connectorId: "connector",
    filePath,
    fileSize: DUNE_SIZE,
    fileModifiedAt: MODIFIED_AT,
  },
})

const toBookFile = (
  filePath: string,
): SynchronizeAbleItem<"synology-file-station"> => ({
  type: "file",
  name: filePath.slice(filePath.lastIndexOf("/") + 1),
  modifiedAt: MODIFIED_AT,
  linkData: {
    connectorId: "connector",
    filePath,
    fileSize: DUNE_SIZE,
    fileModifiedAt: MODIFIED_AT,
  },
})

const createUserDb = ({
  nasUrl,
  links = [],
}: {
  nasUrl: string
  links?: ReadonlyArray<LinkDocTypeForSource<"synology-file-station">>
}) => {
  const connector: SynologyFileStationConnectorDocType = {
    id: "connector",
    type: "synology-file-station",
    url: nasUrl,
    username: "reader",
    passwordAsSecretId: "password-secret",
  }

  const db = {
    get: async function getSettings() {
      return { _id: "settings", connectors: [connector] }
    },
    find: async function findLinks() {
      return { docs: links, bookmark: "nil" }
    },
    fetchRevs: async function fetchBookRevisions({ keys }: { keys: string[] }) {
      return {
        offset: 0,
        total_rows: keys.length,
        rows: keys.map((key) => ({ id: key, key, value: { rev: "1-a" } })),
      }
    },
  }

  // Partial fake: the plugin only reads the settings, links and book states.
  return db as unknown as createNano.DocumentScope<unknown>
}

const toSyncContext = ({
  db,
  everything,
  pickedPaths,
}: {
  db: createNano.DocumentScope<unknown>
  everything?: boolean
  pickedPaths: string[]
}) => {
  const librarySync: LibrarySyncDocTypeFor<"synology-file-station"> = {
    _id: "library-sync",
    _rev: "1-library-sync",
    rxdbMeta: { lwt: 0 },
    rx_model: "datasource",
    type: "synology-file-station",
    createdAt: "2026-01-01T00:00:00.000Z",
    modifiedAt: null,
    lastSyncedAt: null,
    syncStatus: null,
    data_v2: { connectorId: "connector", everything, items: pickedPaths },
  }

  return {
    userName: "user",
    dataSourceId: librarySync._id,
    sourceType: "synology-file-station" as const,
    librarySync,
    providerCredentials: { password: "dsm-password" },
    syncReport: new SyncReport(librarySync._id, "user"),
    db,
  }
}

describe("Synology File Station source plugin", () => {
  beforeEach(() => {
    setPrivateNetworkRequestsAllowed(true)
  })

  afterEach(() => {
    setPrivateNetworkRequestsAllowed(false)
  })

  describe("sync", () => {
    it("lists the supported files of the picked folders by path, with their size and date, once each", async () => {
      const nas = await startNas(answerAsFileStation)

      const listing = await sourcePlugin.sync(
        toSyncContext({
          db: createUserDb({ nasUrl: nas.url }),
          pickedPaths: ["/books", "/books/Sci-Fi"],
        }),
      )

      expect(listing).toEqual({
        items: [
          {
            type: "folder",
            name: "books",
            modifiedAt: MODIFIED_AT,
            linkData: { connectorId: "connector", filePath: "/books" },
            items: [
              toBookFile("/books/Dune.epub"),
              {
                type: "folder",
                name: "Sci-Fi",
                modifiedAt: MODIFIED_AT,
                linkData: {
                  connectorId: "connector",
                  filePath: "/books/Sci-Fi",
                },
                items: [toBookFile("/books/Sci-Fi/Foundation.epub")],
              },
            ],
          },
        ],
      })
    })

    it("lists a picked file by its path, with its size and date", async () => {
      const nas = await startNas(answerAsFileStation)

      const listing = await sourcePlugin.sync(
        toSyncContext({
          db: createUserDb({ nasUrl: nas.url }),
          pickedPaths: ["/books/Sci-Fi/Foundation.epub"],
        }),
      )

      expect(listing).toEqual({
        items: [toBookFile("/books/Sci-Fi/Foundation.epub")],
      })
    })

    it("lists the supported files of every shared folder with Everything, and ignores the picks", async () => {
      const nas = await startNas(answerAsFileStation)

      const listing = await sourcePlugin.sync(
        toSyncContext({
          db: createUserDb({ nasUrl: nas.url }),
          everything: true,
          pickedPaths: ["/books/Renamed"],
        }),
      )

      expect(listing).toEqual({
        items: [
          {
            type: "folder",
            name: "books",
            modifiedAt: MODIFIED_AT,
            linkData: { connectorId: "connector", filePath: "/books" },
            items: [
              toBookFile("/books/Dune.epub"),
              {
                type: "folder",
                name: "Sci-Fi",
                modifiedAt: MODIFIED_AT,
                linkData: {
                  connectorId: "connector",
                  filePath: "/books/Sci-Fi",
                },
                items: [toBookFile("/books/Sci-Fi/Foundation.epub")],
              },
            ],
          },
        ],
      })
    })

    it("refuses a library sync with neither Everything nor a pick", async () => {
      const nas = await startNas(answerAsFileStation)

      await expect(
        sourcePlugin.sync(
          toSyncContext({
            db: createUserDb({ nasUrl: nas.url }),
            pickedPaths: [],
          }),
        ),
      ).rejects.toThrow("library sync not found or invalid")
      expect(nas.receiveRequest).not.toHaveBeenCalled()
    })

    it("fails when a picked path no longer exists on the NAS", async () => {
      const nas = await startNas(answerAsFileStation)

      const sync = sourcePlugin.sync(
        toSyncContext({
          db: createUserDb({ nasUrl: nas.url }),
          pickedPaths: ["/books/Renamed"],
        }),
      )

      await expect(
        sync.catch(function readKind(error: unknown) {
          throw toRemoteRequestKind(error)
        }),
      ).rejects.toBe("not-found")
    })
  })

  describe("findMovedLinks", () => {
    it("finds the book file of a file renamed in a picked folder without signing in to the NAS", async () => {
      const nas = await startNas(answerAsFileStation)
      const link = toLink("dune", "/books/Old Dune.epub")
      const renamedFile = toBookFile("/books/Dune.epub")
      const db = createUserDb({ nasUrl: nas.url, links: [link] })

      const movedLinks = await sourcePlugin.findMovedLinks(
        { files: [renamedFile], bookFiles: [renamedFile] },
        toSyncContext({ db, pickedPaths: ["/books"] }),
      )

      expect(movedLinks).toEqual([{ link, linkData: renamedFile.linkData }])
      expect(nas.receiveRequest).not.toHaveBeenCalled()
    })

    it("asks the NAS about a book file outside the picked folders", async () => {
      const nas = await startNas(answerAsFileStation)
      const movedFile = toBookFile("/books/Dune.epub")
      const goneLink = toLink("gone", "/archive/Dune.epub")
      const keptLink = toLink("kept", "/books/Sci-Fi/Foundation.epub")

      const movedLinks = await sourcePlugin.findMovedLinks(
        { files: [movedFile], bookFiles: [movedFile] },
        toSyncContext({
          db: createUserDb({ nasUrl: nas.url, links: [goneLink, keptLink] }),
          pickedPaths: ["/books/Dune.epub"],
        }),
      )

      expect(movedLinks).toEqual([
        { link: goneLink, linkData: movedFile.linkData },
      ])
      const askedPaths = nas.receiveRequest.mock.calls.flatMap(([params]) =>
        params.method === "getinfo" ? [params.path] : [],
      )

      expect(askedPaths.sort()).toEqual([
        JSON.stringify(["/archive/Dune.epub"]),
        JSON.stringify(["/books/Sci-Fi/Foundation.epub"]),
      ])
    })

    it("counts a book file that no shared folder holds as gone with Everything, without signing in to the NAS", async () => {
      const nas = await startNas(answerAsFileStation)
      const movedFile = toBookFile("/books/Dune.epub")
      const goneLink = toLink("gone", "/archive/Dune.epub")

      const movedLinks = await sourcePlugin.findMovedLinks(
        { files: [movedFile], bookFiles: [movedFile] },
        toSyncContext({
          db: createUserDb({ nasUrl: nas.url, links: [goneLink] }),
          everything: true,
          pickedPaths: [],
        }),
      )

      expect(movedLinks).toEqual([
        { link: goneLink, linkData: movedFile.linkData },
      ])
      expect(nas.receiveRequest).not.toHaveBeenCalled()
    })

    it("fails when DSM refuses to read a book file for another reason than a missing path", async () => {
      const nas = await startNas(answerAsFileStation)
      const movedFile = toBookFile("/books/Dune.epub")

      const findMovedLinks = sourcePlugin.findMovedLinks(
        { files: [movedFile], bookFiles: [movedFile] },
        toSyncContext({
          db: createUserDb({
            nasUrl: nas.url,
            links: [toLink("private", UNREADABLE_PATH)],
          }),
          pickedPaths: ["/books"],
        }),
      )

      await expect(findMovedLinks).rejects.toThrow(
        "DSM could not read the item",
      )
    })
  })

  describe("getFileMetadata", () => {
    it("reads the name, size and date of a book file from its path", async () => {
      const nas = await startNas(answerAsFileStation)

      const metadata = await sourcePlugin.getFileMetadata({
        link: toLink("dune", "/books/Dune.epub"),
        providerCredentials: { password: "dsm-password" },
        db: createUserDb({ nasUrl: nas.url }),
      })

      expect(metadata).toEqual({
        bookMetadata: { size: String(DUNE_SIZE) },
        canDownload: true,
        modifiedAt: MODIFIED_AT,
        name: "Dune.epub",
      })
    })
  })

  describe("getFolderMetadata", () => {
    it("reads the name and date of a folder from its path", async () => {
      const nas = await startNas(answerAsFileStation)

      const metadata = await sourcePlugin.getFolderMetadata({
        link: toLink("sci-fi", "/books/Sci-Fi"),
        providerCredentials: { password: "dsm-password" },
        db: createUserDb({ nasUrl: nas.url }),
      })

      expect(metadata).toEqual({ modifiedAt: MODIFIED_AT, name: "Sci-Fi" })
    })
  })
})
