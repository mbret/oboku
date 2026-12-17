import type { Mock } from "vitest"
import { Test, type TestingModule } from "@nestjs/testing"
import { getRepositoryToken } from "@nestjs/typeorm"
import type { SettingsDocType } from "@oboku/shared"
import { CouchService } from "../couch/couch.service.js"
import { CoversService } from "../covers/covers.service.js"
import { RefreshTokenPostgresEntity } from "../features/postgres/entities.js"
import { MigrationService } from "./migration.service.js"

const USER_EMAIL = "reader@example.com"
const USER_DB_NAME = `userdb-${Buffer.from(USER_EMAIL).toString("hex")}`

const couchError = (statusCode: number) =>
  Object.assign(new Error(`couch ${statusCode}`), { statusCode })

const SETTINGS: SettingsDocType & { _rev: string } = {
  _id: "settings",
  _rev: "1-a",
  readerGlobalFontScale: 1.2,
  connectors: [
    {
      id: "nas-webdav",
      type: "webdav",
      url: "192.168.1.10/dav",
      username: "reader",
      passwordAsSecretId: "nas-secret",
      allowSelfSigned: true,
    },
    {
      id: "nas-drive",
      type: "synology-drive",
      url: "  nas.local:5000 ",
      username: "reader",
      passwordAsSecretId: "nas-secret",
    },
    {
      id: "koofr",
      type: "webdav",
      url: "http://nas.local:5005/dav",
      username: "reader",
      passwordAsSecretId: "koofr-secret",
    },
    {
      id: "blank",
      type: "webdav",
      url: "",
      username: "reader",
      passwordAsSecretId: "nas-secret",
    },
    {
      id: "catalog",
      type: "opds",
      url: "catalog.example.com/opds",
      username: "reader",
      passwordAsSecretId: "catalog-secret",
    },
  ],
}

const KOOFR_LIBRARY_SYNC = {
  _id: "koofr-sync",
  _rev: "1-a",
  rx_model: "datasource",
  type: "koofr",
}

const DROPBOX_LIBRARY_SYNC = {
  _id: "dropbox-sync",
  _rev: "1-a",
  rx_model: "datasource",
  type: "dropbox",
}

const WEBDAV_LIBRARY_SYNC = {
  _id: "webdav-sync",
  _rev: "1-a",
  rx_model: "datasource",
  type: "webdav",
}

const findLibrarySyncsOfTheirType = (
  librarySyncs: ReadonlyArray<{ type: string; [field: string]: unknown }>,
) =>
  async function findLibrarySyncsOfType({
    selector,
  }: {
    selector: { type?: string }
  }) {
    return { docs: librarySyncs.filter(({ type }) => type === selector.type) }
  }

const MIGRATED_CONNECTORS = [
  { ...SETTINGS.connectors?.[0], url: "https://192.168.1.10/dav" },
  { ...SETTINGS.connectors?.[1], url: "https://nas.local:5000" },
  ...(SETTINGS.connectors?.slice(2) ?? []),
]

describe("MigrationService", () => {
  let service: MigrationService
  let findUsers: Mock
  let getUserDoc: Mock
  let insertUserDoc: Mock
  let findUserDocs: Mock
  let bulkUserDocs: Mock

  beforeEach(async () => {
    findUsers = vi.fn().mockResolvedValue({ docs: [{ name: USER_EMAIL }] })
    getUserDoc = vi.fn()
    insertUserDoc = vi.fn().mockResolvedValue({ ok: true })
    findUserDocs = vi.fn().mockResolvedValue({ docs: [] })
    bulkUserDocs = vi.fn().mockResolvedValue([])

    const adminNano = {
      use: vi.fn((dbName: string) =>
        dbName === "_users"
          ? { find: findUsers }
          : {
              get: getUserDoc,
              insert: insertUserDoc,
              find: findUserDocs,
              bulk: bulkUserDocs,
            },
      ),
      db: { list: vi.fn().mockResolvedValue([USER_DB_NAME]) },
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MigrationService,
        {
          provide: CouchService,
          useValue: {
            createAdminNanoInstance: vi.fn().mockResolvedValue(adminNano),
          },
        },
        { provide: CoversService, useValue: {} },
        {
          provide: getRepositoryToken(RefreshTokenPostgresEntity),
          useValue: {},
        },
      ],
    }).compile()

    service = module.get(MigrationService)
  })

  it("adds https:// to WebDAV and Synology Drive URLs without a scheme, once", async () => {
    getUserDoc.mockResolvedValue(SETTINGS)

    const firstRun = await service.migrateConnectorUrlSchemes()

    getUserDoc.mockResolvedValue({
      ...insertUserDoc.mock.calls[0]?.[0],
      _rev: "2-b",
    })

    const secondRun = await service.migrateConnectorUrlSchemes()

    expect(firstRun).toEqual({ usersMigrated: 1, connectorsUpdated: 2 })
    expect(secondRun).toEqual({ usersMigrated: 0, connectorsUpdated: 0 })
    expect(insertUserDoc.mock.calls).toEqual([
      [{ ...SETTINGS, connectors: MIGRATED_CONNECTORS }],
    ])
  })

  it("skips a user without a settings document", async () => {
    getUserDoc.mockRejectedValue(couchError(404))

    const result = await service.migrateConnectorUrlSchemes()

    expect(result).toEqual({ usersMigrated: 0, connectorsUpdated: 0 })
    expect(insertUserDoc).not.toHaveBeenCalled()
  })

  it("reads the settings again when a device changes them during the run", async () => {
    const settingsChangedByDevice = { ...SETTINGS, _rev: "2-b" }
    getUserDoc
      .mockResolvedValueOnce(SETTINGS)
      .mockResolvedValueOnce(settingsChangedByDevice)
    insertUserDoc
      .mockRejectedValueOnce(couchError(409))
      .mockResolvedValueOnce({ ok: true })

    const result = await service.migrateConnectorUrlSchemes()

    expect(result).toEqual({ usersMigrated: 1, connectorsUpdated: 2 })
    expect(insertUserDoc.mock.lastCall).toEqual([
      { ...settingsChangedByDevice, connectors: MIGRATED_CONNECTORS },
    ])
  })

  it("adds https:// to the connector URLs at startup", async () => {
    getUserDoc.mockResolvedValue(SETTINGS)

    service.onApplicationBootstrap()

    await expect
      .poll(() => insertUserDoc.mock.calls)
      .toEqual([[{ ...SETTINGS, connectors: MIGRATED_CONNECTORS }]])
  })

  it("does not let a failing startup run crash the API", async () => {
    findUsers.mockRejectedValue(new Error("couch is down"))

    expect(() => service.onApplicationBootstrap()).not.toThrow()
    await new Promise(process.nextTick)
  })

  it("moves the legacy WebDAV connectors that have an id into connectors", async () => {
    const legacyConnector = {
      id: "legacy",
      url: "https://nas.local/dav",
      username: "reader",
      passwordAsSecretId: "nas-secret",
    }
    getUserDoc.mockResolvedValue({
      _id: "settings",
      _rev: "1-a",
      connectors: [],
      webdavConnectors: [
        legacyConnector,
        { ...legacyConnector, id: undefined, url: "https://other.local/dav" },
      ],
    })

    const result = await service.migrateWebdavConnectorsToConnectors()

    expect(result).toEqual({ usersMigrated: 1, connectorsCreated: 1 })
    expect(insertUserDoc.mock.calls).toEqual([
      [
        {
          _id: "settings",
          _rev: "1-a",
          connectors: [{ ...legacyConnector, type: "webdav" }],
        },
      ],
    ])
  })

  it("rewrites the legacy WebDAV resource ids of links and shelves", async () => {
    const legacyLink = {
      _id: "link-1",
      rx_model: "link",
      type: "webdav",
      resourceId: "webdav://nas.local:%2Fbooks%2Fa.epub",
    }
    const canonicalLink = {
      _id: "link-2",
      rx_model: "link",
      type: "webdav",
      resourceId: "webdav://%2Fbooks%2Fb.epub",
    }
    const legacyShelf = {
      _id: "shelf-1",
      rx_model: "obokucollection",
      linkType: "webdav",
      linkResourceId: "webdav://_:%2Fbooks",
    }
    findUserDocs.mockImplementation(async function findByModel({ selector }) {
      return {
        docs:
          selector.rx_model === "link"
            ? [legacyLink, canonicalLink]
            : [legacyShelf],
      }
    })

    const result = await service.migrateWebdavResourceIds()

    expect(result).toEqual({
      usersMigrated: 1,
      linksUpdated: 1,
      collectionsUpdated: 1,
    })
    expect(bulkUserDocs.mock.calls).toEqual([
      [
        {
          docs: [
            { ...legacyLink, resourceId: "webdav://%2Fbooks%2Fa.epub" },
            { ...legacyShelf, linkResourceId: "webdav://%2Fbooks" },
          ],
        },
      ],
    ])
  })

  it("moves the directives of a Koofr library sync to directives, under the identity of their item, in place of the entry stored for the same item only", async () => {
    const booksTarget = {
      connectorId: "koofr",
      mountId: "mount",
      filePath: "/Books",
    }
    const mangaTarget = { ...booksTarget, filePath: "/Manga" }
    findUserDocs.mockResolvedValue({
      docs: [
        {
          ...KOOFR_LIBRARY_SYNC,
          data_v2: {
            connectorId: "koofr",
            everything: true,
            directives: [
              { mountId: "mount", path: "/Books", directives: ["ignore"] },
              { mountId: "mount", path: "/Comics", directives: ["not-shelf"] },
            ],
          },
          directives: [
            { target: booksTarget, directives: ["shelf"] },
            { target: mangaTarget, directives: ["shelf"] },
          ],
        },
      ],
    })
    bulkUserDocs.mockResolvedValue([{ id: "koofr-sync", rev: "2-b" }])

    const result = await service.migrateKoofrDirectives()

    expect(result).toEqual({ usersMigrated: 1, librarySyncsUpdated: 1 })
    expect(bulkUserDocs.mock.calls).toEqual([
      [
        {
          docs: [
            {
              ...KOOFR_LIBRARY_SYNC,
              data_v2: { connectorId: "koofr", everything: true },
              directives: [
                { target: mangaTarget, directives: ["shelf"] },
                { target: booksTarget, directives: ["ignore"] },
                {
                  target: { ...booksTarget, filePath: "/Comics" },
                  directives: ["not-shelf"],
                },
              ],
            },
          ],
        },
      ],
    ])
  })

  it("drops an empty or malformed list of Koofr directives", async () => {
    const storedDirectives = [
      {
        target: { connectorId: "koofr", mountId: "mount", filePath: "/" },
        directives: ["not-shelf"],
      },
    ]
    const withLegacyDirectives = (_id: string, directives: unknown) => ({
      ...KOOFR_LIBRARY_SYNC,
      _id,
      data_v2: { connectorId: "koofr", directives },
      directives: storedDirectives,
    })
    findUserDocs.mockResolvedValue({
      docs: [
        withLegacyDirectives("empty", []),
        withLegacyDirectives("malformed", null),
      ],
    })
    bulkUserDocs.mockResolvedValue([
      { id: "empty", rev: "2-b" },
      { id: "malformed", rev: "2-b" },
    ])

    await service.migrateKoofrDirectives()

    const withoutLegacyDirectives = (_id: string) => ({
      ...KOOFR_LIBRARY_SYNC,
      _id,
      data_v2: { connectorId: "koofr" },
      directives: storedDirectives,
    })
    expect(bulkUserDocs.mock.calls).toEqual([
      [
        {
          docs: [
            withoutLegacyDirectives("empty"),
            withoutLegacyDirectives("malformed"),
          ],
        },
      ],
    ])
  })

  it("skips a Koofr directive entry with no directives", async () => {
    findUserDocs.mockResolvedValue({
      docs: [
        {
          ...KOOFR_LIBRARY_SYNC,
          data_v2: {
            connectorId: "koofr",
            directives: [
              { mountId: "mount", path: "/Books", directives: [] },
              { mountId: "mount", path: "/Comics", directives: ["not-shelf"] },
            ],
          },
        },
      ],
    })
    bulkUserDocs.mockResolvedValue([{ id: "koofr-sync", rev: "2-b" }])

    await service.migrateKoofrDirectives()

    expect(bulkUserDocs.mock.calls).toEqual([
      [
        {
          docs: [
            {
              ...KOOFR_LIBRARY_SYNC,
              data_v2: { connectorId: "koofr" },
              directives: [
                {
                  target: {
                    connectorId: "koofr",
                    mountId: "mount",
                    filePath: "/Comics",
                  },
                  directives: ["not-shelf"],
                },
              ],
            },
          ],
        },
      ],
    ])
  })

  it("leaves a Koofr library sync with no connector", async () => {
    findUserDocs.mockResolvedValue({
      docs: [
        {
          ...KOOFR_LIBRARY_SYNC,
          data_v2: {
            directives: [
              { mountId: "mount", path: "/", directives: ["ignore"] },
            ],
          },
        },
      ],
    })

    const result = await service.migrateKoofrDirectives()

    expect(result).toEqual({ usersMigrated: 0, librarySyncsUpdated: 0 })
    expect(bulkUserDocs).not.toHaveBeenCalled()
  })

  it("counts only the Koofr library syncs that CouchDB accepted", async () => {
    const withLegacyDirectives = (_id: string) => ({
      ...KOOFR_LIBRARY_SYNC,
      _id,
      data_v2: {
        connectorId: "koofr",
        directives: [{ mountId: "mount", path: "/", directives: ["ignore"] }],
      },
    })
    findUserDocs.mockResolvedValue({
      docs: [withLegacyDirectives("first"), withLegacyDirectives("second")],
    })
    bulkUserDocs.mockResolvedValue([
      { id: "first", rev: "2-b" },
      { id: "second", error: "forbidden", reason: "Invalid document." },
    ])

    const result = await service.migrateKoofrDirectives()

    expect(result).toEqual({ usersMigrated: 1, librarySyncsUpdated: 1 })
  })

  it("moves the Koofr directives at startup", async () => {
    findUserDocs.mockImplementation(
      findLibrarySyncsOfTheirType([
        {
          ...KOOFR_LIBRARY_SYNC,
          data_v2: {
            connectorId: "koofr",
            directives: [
              { mountId: "mount", path: "/", directives: ["ignore"] },
            ],
          },
        },
      ]),
    )

    service.onApplicationBootstrap()

    await expect
      .poll(() => bulkUserDocs.mock.calls)
      .toEqual([
        [
          {
            docs: [
              {
                ...KOOFR_LIBRARY_SYNC,
                data_v2: { connectorId: "koofr" },
                directives: [
                  {
                    target: {
                      connectorId: "koofr",
                      mountId: "mount",
                      filePath: "/",
                    },
                    directives: ["ignore"],
                  },
                ],
              },
            ],
          },
        ],
      ])
  })

  it("moves the folder of a Dropbox library sync to its picks, with the not-shelf directive in place of the entry stored for the folder", async () => {
    const comicsDirectives = {
      target: { fileId: "id:comics" },
      directives: ["ignore"],
    }
    findUserDocs.mockResolvedValue({
      docs: [
        {
          ...DROPBOX_LIBRARY_SYNC,
          data_v2: {
            folderId: "id:books",
            folderName: "Books",
            items: ["id:manga", "id:books"],
          },
          directives: [
            { target: { fileId: "id:books" }, directives: ["shelf"] },
            comicsDirectives,
          ],
        },
      ],
    })
    bulkUserDocs.mockResolvedValue([{ id: "dropbox-sync", rev: "2-b" }])

    const result = await service.migrateDropboxLibrarySyncs()

    expect(result).toEqual({ usersMigrated: 1, librarySyncsUpdated: 1 })
    expect(bulkUserDocs.mock.calls).toEqual([
      [
        {
          docs: [
            {
              ...DROPBOX_LIBRARY_SYNC,
              data_v2: { items: ["id:manga", "id:books"] },
              directives: [
                comicsDirectives,
                { target: { fileId: "id:books" }, directives: ["not-shelf"] },
              ],
            },
          ],
        },
      ],
    ])
  })

  it("drops an empty Dropbox folder with no directive", async () => {
    findUserDocs.mockResolvedValue({
      docs: [{ ...DROPBOX_LIBRARY_SYNC, data_v2: { folderId: "" } }],
    })
    bulkUserDocs.mockResolvedValue([{ id: "dropbox-sync", rev: "2-b" }])

    await service.migrateDropboxLibrarySyncs()

    expect(bulkUserDocs.mock.calls).toEqual([
      [{ docs: [{ ...DROPBOX_LIBRARY_SYNC, data_v2: { items: [] } }] }],
    ])
  })

  it("counts only the Dropbox library syncs that CouchDB accepted", async () => {
    const withFolder = (_id: string) => ({
      ...DROPBOX_LIBRARY_SYNC,
      _id,
      data_v2: { folderId: "id:books" },
    })
    findUserDocs.mockResolvedValue({
      docs: [withFolder("first"), withFolder("second")],
    })
    bulkUserDocs.mockResolvedValue([
      { id: "first", rev: "2-b" },
      { id: "second", error: "forbidden", reason: "Invalid document." },
    ])

    const result = await service.migrateDropboxLibrarySyncs()

    expect(result).toEqual({ usersMigrated: 1, librarySyncsUpdated: 1 })
  })

  it("moves the Dropbox folders at startup", async () => {
    findUserDocs.mockImplementation(
      findLibrarySyncsOfTheirType([
        { ...DROPBOX_LIBRARY_SYNC, data_v2: { folderId: "id:books" } },
      ]),
    )

    service.onApplicationBootstrap()

    await expect
      .poll(() => bulkUserDocs.mock.calls)
      .toEqual([
        [
          {
            docs: [
              {
                ...DROPBOX_LIBRARY_SYNC,
                data_v2: { items: ["id:books"] },
                directives: [
                  { target: { fileId: "id:books" }, directives: ["not-shelf"] },
                ],
              },
            ],
          },
        ],
      ])
  })

  it("moves the directory of a WebDAV library sync to its picks by its path, with the not-shelf directive in place of the entry stored for it", async () => {
    const comicsDirectives = {
      target: { connectorId: "nas", filePath: "/Comics" },
      directives: ["ignore"],
    }
    findUserDocs.mockResolvedValue({
      docs: [
        {
          ...WEBDAV_LIBRARY_SYNC,
          data_v2: { connectorId: "nas", directory: "Books/Sci-Fi" },
          directives: [
            {
              target: { connectorId: "nas", filePath: "/Books/Sci-Fi" },
              directives: ["shelf"],
            },
            comicsDirectives,
          ],
        },
      ],
    })
    bulkUserDocs.mockResolvedValue([{ id: "webdav-sync", rev: "2-b" }])

    const result = await service.migrateWebdavLibrarySyncs()

    expect(result).toEqual({ usersMigrated: 1, librarySyncsUpdated: 1 })
    expect(bulkUserDocs.mock.calls).toEqual([
      [
        {
          docs: [
            {
              ...WEBDAV_LIBRARY_SYNC,
              data_v2: { connectorId: "nas", items: ["/Books/Sci-Fi"] },
              directives: [
                comicsDirectives,
                {
                  target: { connectorId: "nas", filePath: "/Books/Sci-Fi" },
                  directives: ["not-shelf"],
                },
              ],
            },
          ],
        },
      ],
    ])
  })

  it.each(["/Books", "Books//", "./Books"])(
    "picks the directory %j of a WebDAV library sync with no connector by the path that the WebDAV client gives it, with no directive",
    async (directory) => {
      findUserDocs.mockResolvedValue({
        docs: [{ ...WEBDAV_LIBRARY_SYNC, data_v2: { directory } }],
      })
      bulkUserDocs.mockResolvedValue([{ id: "webdav-sync", rev: "2-b" }])

      await service.migrateWebdavLibrarySyncs()

      expect(bulkUserDocs.mock.calls).toEqual([
        [
          {
            docs: [{ ...WEBDAV_LIBRARY_SYNC, data_v2: { items: ["/Books"] } }],
          },
        ],
      ])
    },
  )

  it.each(["", "/", "//", null])(
    "moves the directory %j of a WebDAV library sync, the connector's URL, to Everything",
    async (directory) => {
      findUserDocs.mockResolvedValue({
        docs: [
          {
            ...WEBDAV_LIBRARY_SYNC,
            data_v2: { connectorId: "nas", directory },
          },
        ],
      })
      bulkUserDocs.mockResolvedValue([{ id: "webdav-sync", rev: "2-b" }])

      await service.migrateWebdavLibrarySyncs()

      expect(bulkUserDocs.mock.calls).toEqual([
        [
          {
            docs: [
              {
                ...WEBDAV_LIBRARY_SYNC,
                data_v2: { connectorId: "nas", everything: true, items: [] },
              },
            ],
          },
        ],
      ])
    },
  )

  it("counts only the WebDAV library syncs that CouchDB accepted", async () => {
    const withDirectory = (_id: string) => ({
      ...WEBDAV_LIBRARY_SYNC,
      _id,
      data_v2: { connectorId: "nas", directory: "Books" },
    })
    findUserDocs.mockResolvedValue({
      docs: [withDirectory("first"), withDirectory("second")],
    })
    bulkUserDocs.mockResolvedValue([
      { id: "first", rev: "2-b" },
      { id: "second", error: "forbidden", reason: "Invalid document." },
    ])

    const result = await service.migrateWebdavLibrarySyncs()

    expect(result).toEqual({ usersMigrated: 1, librarySyncsUpdated: 1 })
  })

  it("moves the WebDAV directories at startup", async () => {
    findUserDocs.mockImplementation(
      findLibrarySyncsOfTheirType([
        {
          ...WEBDAV_LIBRARY_SYNC,
          data_v2: { connectorId: "nas", directory: "/Books" },
        },
      ]),
    )

    service.onApplicationBootstrap()

    await expect
      .poll(() => bulkUserDocs.mock.calls)
      .toEqual([
        [
          {
            docs: [
              {
                ...WEBDAV_LIBRARY_SYNC,
                data_v2: { connectorId: "nas", items: ["/Books"] },
                directives: [
                  {
                    target: { connectorId: "nas", filePath: "/Books" },
                    directives: ["not-shelf"],
                  },
                ],
              },
            ],
          },
        ],
      ])
  })
})
