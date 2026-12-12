import { type INestApplication, ValidationPipe } from "@nestjs/common"
import { APP_FILTER, APP_GUARD } from "@nestjs/core"
import { JwtService } from "@nestjs/jwt"
import { Test } from "@nestjs/testing"
import { ObokuErrorCode } from "@oboku/shared"
import request from "supertest"
import type { App } from "supertest/types.js"
import type { FileStat } from "webdav"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AuthGuard, type TokenPayload } from "../auth/auth.guard.js"
import { SecretsService } from "../config/SecretsService.js"
import { createNonPublicAddressError } from "../http/publicAddress.js"
import { createStatusFailure } from "../http/remoteRequestError.js"
import {
  allowServers,
  forgetAllowedServers,
} from "../plugins/opds/catalog.fixture.js"
import {
  NAS_BOOKS_FOLDER,
  NAS_DUNE_FILE,
  NAS_PASSWORD,
  NAS_SID,
  NAS_USERNAME,
  startNas,
} from "../plugins/synology-drive/nas.fixture.js"
import { ConnectorsController } from "./connectors.controller.js"
import { ConnectorsService } from "./connectors.service.js"
import { ObokuErrorFilter } from "../http/obokuErrorFilter.js"

const { listWebdavDirectory } = vi.hoisted(function createWebdavSpies() {
  return { listWebdavDirectory: vi.fn() }
})

vi.mock(
  "../plugins/webdav/index.js",
  async function mockWebdavListing(importOriginal) {
    return {
      ...(await importOriginal<typeof import("../plugins/webdav/index.js")>()),
      listWebdavDirectory,
    }
  },
)

const READER_SESSION = "reader-session"

const readerTokenPayload: TokenPayload = {
  name: "reader@example.com",
  sub: "reader@example.com",
  userId: 1,
  "couchdb.roles": [],
}

const PASSWORD = "koofr-app-password"

const KOOFR_CONNECTION = {
  url: "https://app.koofr.net/dav/Koofr",
  username: "reader@example.com",
  providerCredentials: { password: PASSWORD },
  allowSelfSigned: false,
}

const BOOKS_DIRECTORY: FileStat = {
  filename: "/Books/Comics",
  basename: "Comics",
  lastmod: "Mon, 16 Nov 2026 08:00:00 GMT",
  size: 0,
  type: "directory",
  etag: null,
}

const DUNE_FILE: FileStat = {
  filename: "/Books/Dune.epub",
  basename: "Dune.epub",
  lastmod: "Mon, 16 Nov 2026 08:00:00 GMT",
  size: 1024,
  type: "file",
  etag: "dune-etag",
  mime: "application/epub+zip",
}

const SERVER_FAILURES: ReadonlyArray<[string, Error, number, ObokuErrorCode]> =
  [
    [
      "a missing directory with 404",
      createStatusFailure("Invalid response: 404", 404),
      404,
      ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
    ],
    [
      "a refused password with 400",
      createStatusFailure("Invalid response: 401", 401),
      400,
      ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
    ],
    [
      "an address the instance does not reach with 400",
      createNonPublicAddressError("nas.local"),
      400,
      ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED,
    ],
  ]

describe("ConnectorsController", () => {
  let app: INestApplication<App>

  const listDirectory = (body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post("/connectors/webdav/directory")
      .set("Authorization", `Bearer ${READER_SESSION}`)
      .send(body)

  const listBooksDirectory = () =>
    listDirectory({ ...KOOFR_CONNECTION, path: "/Books" })

  beforeEach(async () => {
    listWebdavDirectory.mockResolvedValue([BOOKS_DIRECTORY, DUNE_FILE])

    const module = await Test.createTestingModule({
      controllers: [ConnectorsController],
      providers: [
        ConnectorsService,
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_FILTER, useClass: ObokuErrorFilter },
        {
          provide: JwtService,
          useValue: {
            verifyAsync: async (token: string) => {
              if (token !== READER_SESSION) throw new Error("no session")

              return readerTokenPayload
            },
          },
        },
        {
          provide: SecretsService,
          useValue: { getJwtPublicKey: async () => "public key" },
        },
      ],
    }).compile()

    app = module.createNestApplication({ logger: false })
    app.useGlobalPipes(new ValidationPipe())
    await app.init()
  })

  afterEach(async () => {
    await app.close()
    vi.clearAllMocks()
  })

  it("lists the directory from the WebDAV server of the connection the app sends", async () => {
    const response = await listBooksDirectory()

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      items: [
        {
          filename: "/Books/Comics",
          basename: "Comics",
          type: "directory",
        },
        {
          filename: "/Books/Dune.epub",
          basename: "Dune.epub",
          type: "file",
          mime: "application/epub+zip",
          etag: "dune-etag",
        },
      ],
    })
    expect(listWebdavDirectory).toHaveBeenCalledWith({
      url: KOOFR_CONNECTION.url,
      username: KOOFR_CONNECTION.username,
      password: PASSWORD,
      allowSelfSigned: false,
      path: "/Books",
      signal: expect.any(AbortSignal),
    })
  })

  it("answers 401 without a session, reaching no server", async () => {
    const response = await request(app.getHttpServer())
      .post("/connectors/webdav/directory")
      .send({ ...KOOFR_CONNECTION, path: "/Books" })

    expect(response.status).toBe(401)
    expect(listWebdavDirectory).not.toHaveBeenCalled()
  })

  it("answers 400 without a password, reaching no server", async () => {
    const response = await listDirectory({
      ...KOOFR_CONNECTION,
      path: "/Books",
      providerCredentials: {},
    })

    expect(response.status).toBe(400)
    expect(listWebdavDirectory).not.toHaveBeenCalled()
  })

  it.each([
    "http://webdav_server:8080/dav",
    "https://cloud.example.com/remote.php/dav/files/Jane Doe",
  ])("accepts %s as a server address", async (url) => {
    const response = await listDirectory({
      ...KOOFR_CONNECTION,
      url,
      path: "/Books",
    })

    expect(response.status).toBe(200)
    expect(listWebdavDirectory).toHaveBeenCalledWith(
      expect.objectContaining({ url }),
    )
  })

  it.each(["not a url", "ftp://dav.example.com", "dav.example.com"])(
    "refuses %s as a server address, reaching no server",
    async (url) => {
      const response = await listDirectory({
        ...KOOFR_CONNECTION,
        url,
        path: "/Books",
      })

      expect(response.status).toBe(400)
      expect(listWebdavDirectory).not.toHaveBeenCalled()
    },
  )

  it.each(SERVER_FAILURES)(
    "answers %s when the WebDAV server lists the directory",
    async (_, serverFailure, routeStatus, code) => {
      listWebdavDirectory.mockRejectedValue(serverFailure)

      const response = await listBooksDirectory()

      expect(response.status).toBe(routeStatus)
      expect(response.body).toEqual({ errors: [{ code }] })
    },
  )

  describe("Synology Drive", () => {
    afterEach(forgetAllowedServers)

    const post = (path: string, body: Record<string, unknown>) =>
      request(app.getHttpServer())
        .post(`/connectors/synology-drive/${path}`)
        .set("Authorization", `Bearer ${READER_SESSION}`)
        .send(body)

    const startAllowedNas = async () => {
      const nas = await startNas()
      allowServers(nas)

      return nas
    }

    const signIn = (url: string, password = NAS_PASSWORD) =>
      post("sign-in", {
        url,
        username: NAS_USERNAME,
        providerCredentials: { password },
      })

    const duneItem = {
      fileId: NAS_DUNE_FILE.file_id,
      hasChildren: false,
      id: `file:${NAS_DUNE_FILE.file_id}`,
      name: NAS_DUNE_FILE.name,
      path: NAS_DUNE_FILE.display_path,
      type: "file",
    }

    it("signs in to the NAS and answers the session it opened", async () => {
      const nas = await startAllowedNas()

      const response = await signIn(nas.origin)

      expect(response.status).toBe(200)
      expect(response.body).toEqual({ sid: NAS_SID })
    })

    it("answers 400 when the NAS refuses the password", async () => {
      const nas = await startAllowedNas()

      const response = await signIn(nas.origin, "wrong-password")

      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        errors: [
          { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED },
        ],
      })
    })

    it("answers 400 for a NAS the instance does not reach, requesting nothing", async () => {
      const nas = await startNas()

      const response = await signIn(nas.origin)

      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        errors: [{ code: ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED }],
      })
      expect(nas.onRequest).not.toHaveBeenCalled()
    })

    it("lists a folder with the session the app sends", async () => {
      const nas = await startAllowedNas()

      const response = await post("items", {
        url: nas.origin,
        sid: NAS_SID,
        nodeId: `folder:${NAS_BOOKS_FOLDER.file_id}`,
      })

      expect(response.status).toBe(200)
      expect(response.body).toEqual({ items: [duneItem] })
      expect(nas.onRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          _sid: NAS_SID,
          method: "list",
          path: `id:${NAS_BOOKS_FOLDER.file_id}`,
        }),
      )
    })

    it("lists the roots without a node", async () => {
      const nas = await startAllowedNas()

      const response = await post("items", { url: nas.origin, sid: NAS_SID })

      expect(response.status).toBe(200)
      expect(response.body).toEqual({
        items: [
          {
            hasChildren: true,
            id: "root:my-drive",
            name: "My Drive",
            type: "folder",
          },
        ],
      })
    })

    it("answers 400 for a node that is not a folder of the NAS, requesting nothing", async () => {
      const nas = await startAllowedNas()

      const response = await post("items", {
        url: nas.origin,
        sid: NAS_SID,
        nodeId: NAS_BOOKS_FOLDER.name,
      })

      expect(response.status).toBe(400)
      expect(nas.onRequest).not.toHaveBeenCalled()
    })

    it("answers 502 for a session the NAS does not know", async () => {
      const nas = await startAllowedNas()

      const response = await post("items", {
        url: nas.origin,
        sid: "expired-session",
        nodeId: "root:my-drive",
      })

      expect(response.status).toBe(502)
      expect(response.body).toEqual({
        errors: [
          {
            code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
          },
        ],
      })
    })

    it("reads an item with the session the app sends", async () => {
      const nas = await startAllowedNas()

      const response = await post("item", {
        url: nas.origin,
        sid: NAS_SID,
        fileId: NAS_DUNE_FILE.file_id,
      })

      expect(response.status).toBe(200)
      expect(response.body).toEqual(duneItem)
      expect(nas.onRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          _sid: NAS_SID,
          method: "get",
          path: `id:${NAS_DUNE_FILE.file_id}`,
        }),
      )
    })
  })
})
