import { EventEmitter2 } from "@nestjs/event-emitter"
import { Test } from "@nestjs/testing"
import { ObokuErrorCode } from "@oboku/shared"
import type createNano from "nano"
import { firstValueFrom, Subject } from "rxjs"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { AuthUser } from "../auth/auth.guard.js"
import { AppConfigService } from "../config/AppConfigService.js"
import { CouchService } from "../couch/couch.service.js"
import { CoversService } from "../covers/covers.service.js"
import { SyncReportPostgresService } from "../features/postgres/SyncReportPostgresService.js"
import { NotificationsService } from "../notifications/notifications.service.js"
import type { SynchronizeAbleItem } from "../integrations/plugins/types.js"
import { InMemoryTaskQueueService } from "../queue/in-memory-task-queue.service.js"

const { readSource, findMovedFiles } = vi.hoisted(function createPluginSpies() {
  return {
    readSource: vi.fn(),
    findMovedFiles: vi.fn(),
  }
})

vi.mock(
  "../integrations/plugins/plugins.js",
  async function mockPlugins(importOriginal) {
    const registry =
      await importOriginal<
        typeof import("../integrations/plugins/plugins.js")
      >()

    return {
      ...registry,
      getPlugin: () => ({
        type: "URI",
        sync: readSource,
        findMovedLinks: findMovedFiles,
      }),
    }
  },
)

import { LibrarySyncService } from "./library-sync.service.js"
import { createStatusFailure } from "../http/remoteRequestError.js"

const READER: AuthUser = {
  name: "reader@example.com",
  sub: "reader@example.com",
  userId: 1,
  email: "reader@example.com",
  "couchdb.roles": [],
}

const OTHER_READER: AuthUser = {
  name: "other-reader@example.com",
  sub: "other-reader@example.com",
  userId: 2,
  email: "other-reader@example.com",
  "couchdb.roles": [],
}

const librarySyncNamed = (_id: string) => ({
  _id,
  _rev: "1-a",
  rx_model: "datasource",
  type: "URI",
  tags: [],
})

const saveDocument = vi.fn(async function saveDocument(doc: { _id: string }) {
  return { ok: true, id: doc._id, rev: "2-b" }
})

const findDocuments = vi.fn(async function findLibrarySync(
  query: createNano.MangoQuery,
) {
  const isLibrarySyncQuery = query.selector.rx_model === "datasource"

  return {
    docs: isLibrarySyncQuery
      ? [librarySyncNamed(String(query.selector._id))]
      : [],
  }
})

const getDocument = vi.fn(async function getLibrarySync(id: string) {
  return librarySyncNamed(id)
})

const userDatabase = {
  find: findDocuments,
  get: getDocument,
  insert: saveDocument,
}

const folderOfOneBook = (bookName: string): SynchronizeAbleItem => ({
  type: "folder",
  name: "Fantasy [oboku~no_collection]",
  modifiedAt: "2026-11-01T10:00:00.000Z",
  linkData: { fileId: "fantasy" },
  items: [
    {
      type: "file",
      name: bookName,
      modifiedAt: "2026-11-01T10:00:00.000Z",
      linkData: { fileId: bookName },
    },
  ],
})

const createService = async () => {
  const module = await Test.createTestingModule({
    providers: [
      LibrarySyncService,
      InMemoryTaskQueueService,
      {
        provide: AppConfigService,
        useValue: { LIBRARY_SYNC_MAX_CONCURRENT_ITEMS: 10 },
      },
      { provide: CoversService, useValue: {} },
      { provide: EventEmitter2, useValue: {} },
      {
        provide: SyncReportPostgresService,
        useValue: { save: async () => {} },
      },
      {
        provide: NotificationsService,
        useValue: { sendSyncFinishedNotification: async () => {} },
      },
      {
        provide: CouchService,
        useValue: { createNanoInstanceForUser: async () => userDatabase },
      },
    ],
  }).compile()
  await module.init()

  return module.get(LibrarySyncService)
}

describe("LibrarySyncService", () => {
  beforeEach(() => {
    readSource.mockReset()
    findMovedFiles.mockReset()
    saveDocument.mockClear()
    findDocuments.mockClear()
    readSource.mockImplementation(async function listOneBook({
      dataSourceId,
    }: {
      dataSourceId: string
    }) {
      return { items: [folderOfOneBook(`${dataSourceId}.epub`)] }
    })
    findMovedFiles.mockResolvedValue([])
  })

  it("reads the source of a library sync while another one of the user writes, and writes after it", async () => {
    const firstFailure = new Error("The first lookup of moved files failed")
    const secondFailure = new Error("The second lookup of moved files failed")
    const firstMovedFilesLookup = new Subject<never>()
    findMovedFiles.mockImplementation(function findMovedFilesOf(
      _listing: unknown,
      { dataSourceId }: { dataSourceId: string },
    ) {
      return dataSourceId === "library-sync-a"
        ? firstValueFrom(firstMovedFilesLookup)
        : Promise.reject(secondFailure)
    })
    const service = await createService()
    const recordFailure = vi.fn<(error: unknown) => void>()

    const firstSync = service
      .sync({
        dataSourceId: "library-sync-a",
        providerCredentials: {},
        user: READER,
      })
      .catch(recordFailure)
    await vi.waitFor(function expectFirstSyncWrites() {
      expect(findMovedFiles).toHaveBeenCalledTimes(1)
    })

    const secondSync = service
      .sync({
        dataSourceId: "library-sync-b",
        providerCredentials: {},
        user: READER,
      })
      .catch(recordFailure)
    await vi.waitFor(function expectSecondSyncReadItsSource() {
      expect(readSource).toHaveBeenCalledTimes(2)
    })
    await new Promise(setImmediate)

    expect(findMovedFiles).toHaveBeenCalledTimes(1)

    firstMovedFilesLookup.error(firstFailure)
    await firstSync
    await secondSync

    expect(findMovedFiles).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ dataSourceId: "library-sync-b" }),
    )
    expect(recordFailure.mock.calls).toEqual([[firstFailure], [secondFailure]])
    expect(saveDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: "library-sync-a",
        lastSyncErrorCode: ObokuErrorCode.ERROR_LIBRARY_SYNC_INTERNAL,
      }),
    )
  })

  it("lets a library sync of another user write at the same time", async () => {
    const heldMovedFilesLookup = new Subject<never>()
    findMovedFiles.mockImplementation(function findMovedFilesOf(
      _listing: unknown,
      { dataSourceId }: { dataSourceId: string },
    ) {
      return dataSourceId === "library-sync-a"
        ? firstValueFrom(heldMovedFilesLookup)
        : Promise.reject(
            new Error("The other reader's lookup of moved files failed"),
          )
    })
    const service = await createService()
    const ignoreFailure = () => {}

    const readerSync = service
      .sync({
        dataSourceId: "library-sync-a",
        providerCredentials: {},
        user: READER,
      })
      .catch(ignoreFailure)
    await vi.waitFor(function expectReaderSyncWrites() {
      expect(findMovedFiles).toHaveBeenCalledTimes(1)
    })

    await service
      .sync({
        dataSourceId: "library-sync-c",
        providerCredentials: {},
        user: OTHER_READER,
      })
      .catch(ignoreFailure)

    expect(findMovedFiles).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ dataSourceId: "library-sync-c" }),
    )

    heldMovedFilesLookup.error(
      new Error("The reader's lookup of moved files failed"),
    )
    await readerSync
  })

  it("removes the library sync from no shelf when its source is listed in part", async () => {
    readSource.mockResolvedValue({ items: [], isPartial: true })
    const service = await createService()

    await service.sync({
      dataSourceId: "library-sync-a",
      providerCredentials: {},
      user: READER,
    })

    const librarySyncRemovals = findDocuments.mock.calls.filter(
      ([query]) =>
        query.selector.rx_model === "obokucollection" &&
        query.selector.librarySyncIds !== undefined,
    )
    expect(librarySyncRemovals).toEqual([])
  })

  it("records the warning of a sync that succeeds, until a sync succeeds without one", async () => {
    readSource
      .mockResolvedValueOnce({
        items: [],
        isPartial: true,
        warningCode: "crawl-limit-reached",
      })
      .mockResolvedValueOnce({ items: [] })
    const service = await createService()
    const syncLibrary = () =>
      service.sync({
        dataSourceId: "library-sync-a",
        providerCredentials: {},
        user: READER,
      })

    await syncLibrary()

    expect(saveDocument).toHaveBeenLastCalledWith(
      expect.objectContaining({
        _id: "library-sync-a",
        lastSyncErrorCode: null,
        lastSyncWarningCode: "crawl-limit-reached",
      }),
    )

    await syncLibrary()

    expect(saveDocument).toHaveBeenLastCalledWith(
      expect.objectContaining({
        _id: "library-sync-a",
        lastSyncErrorCode: null,
        lastSyncWarningCode: null,
      }),
    )
  })

  it("records why the source of a library sync failed, with the source's error as the cause", async () => {
    const refusedPassword = createStatusFailure(
      "Invalid response: 401 Unauthorized",
      401,
    )
    readSource.mockRejectedValue(refusedPassword)
    findDocuments.mockResolvedValueOnce({
      docs: [{ ...librarySyncNamed("library-sync-a"), type: "webdav" }],
    })
    const service = await createService()

    await expect(
      service.sync({
        dataSourceId: "library-sync-a",
        providerCredentials: { password: "wrong" },
        user: READER,
      }),
    ).rejects.toMatchObject({
      message: refusedPassword.message,
      cause: refusedPassword,
    })

    expect(saveDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: "library-sync-a",
        lastSyncErrorCode:
          ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
      }),
    )
  })

  it("rejects with the error of the sync, not the error of recording the failure, when the library sync is not in the user's database", async () => {
    findDocuments.mockResolvedValueOnce({ docs: [] })
    getDocument.mockRejectedValueOnce(
      Object.assign(new Error("missing"), { statusCode: 404 }),
    )
    const service = await createService()

    await expect(
      service.sync({
        dataSourceId: "library-sync-a",
        providerCredentials: {},
        user: READER,
      }),
    ).rejects.toThrow(
      "Library sync library-sync-a is not in the user's database",
    )
  })

  it("records why the source failed while the sync looked for moved files", async () => {
    findMovedFiles.mockRejectedValue(
      createStatusFailure("Invalid response: 404 Not Found", 404),
    )
    const service = await createService()
    const ignoreFailure = () => {}

    await service
      .sync({
        dataSourceId: "library-sync-a",
        providerCredentials: {},
        user: READER,
      })
      .catch(ignoreFailure)

    expect(saveDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: "library-sync-a",
        lastSyncErrorCode: ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
      }),
    )
  })
})
