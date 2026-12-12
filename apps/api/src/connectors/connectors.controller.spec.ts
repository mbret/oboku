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
import {
  createStatusFailure,
  RemoteRequestError,
} from "../http/remoteRequestError.js"
import { ConnectorsController } from "./connectors.controller.js"
import { ConnectorsService } from "./connectors.service.js"
import { ObokuErrorFilter } from "../http/obokuErrorFilter.js"

const { listWebdavDirectory } = vi.hoisted(function createWebdavSpies() {
  return { listWebdavDirectory: vi.fn() }
})

const { signInSynologyDrive } = vi.hoisted(function createSynologySpies() {
  return { signInSynologyDrive: vi.fn() }
})

vi.mock(
  "../integrations/synology-drive/client.js",
  async function mockSynologySignIn(importOriginal) {
    return {
      ...(await importOriginal<
        typeof import("../integrations/synology-drive/client.js")
      >()),
      signInSynologyDrive,
    }
  },
)

vi.mock(
  "../integrations/webdav/index.js",
  async function mockWebdavListing(importOriginal) {
    return {
      ...(await importOriginal<
        typeof import("../integrations/webdav/index.js")
      >()),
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

const NAS_CONNECTION = {
  url: "https://nas.example.com:5001",
  username: "reader",
  providerCredentials: { password: "dsm-password" },
  allowSelfSigned: true,
}

const NAS_SIGN_IN_FAILURES: ReadonlyArray<
  [string, Error, number, ObokuErrorCode]
> = [
  [
    "a refused password with 400",
    new RemoteRequestError("refused", "Synology Drive refused the sign-in"),
    400,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  ],
  [
    "an address with no Synology API with 502",
    new RemoteRequestError(
      "unreadable-answer",
      "Synology Drive answered 404 at every API address",
    ),
    502,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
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

  const signInToNas = (body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post("/connectors/synology-drive/sign-in")
      .set("Authorization", `Bearer ${READER_SESSION}`)
      .send(body)

  beforeEach(async () => {
    listWebdavDirectory.mockResolvedValue([BOOKS_DIRECTORY, DUNE_FILE])
    signInSynologyDrive.mockResolvedValue({ sid: "dsm-session-id" })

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

  it("signs in to the NAS of the connector the app sends", async () => {
    const response = await signInToNas(NAS_CONNECTION)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ ok: true })
    expect(signInSynologyDrive).toHaveBeenCalledWith(
      {
        baseUrl: NAS_CONNECTION.url,
        username: NAS_CONNECTION.username,
        password: "dsm-password",
      },
      { allowSelfSigned: true, signal: expect.any(AbortSignal) },
    )
  })

  it("answers 400 to a sign-in without a password, reaching no NAS", async () => {
    const response = await signInToNas({
      ...NAS_CONNECTION,
      providerCredentials: {},
    })

    expect(response.status).toBe(400)
    expect(signInSynologyDrive).not.toHaveBeenCalled()
  })

  it.each(NAS_SIGN_IN_FAILURES)(
    "answers %s when the NAS signs in",
    async (_, nasFailure, routeStatus, code) => {
      signInSynologyDrive.mockRejectedValue(nasFailure)

      const response = await signInToNas(NAS_CONNECTION)

      expect(response.status).toBe(routeStatus)
      expect(response.body).toEqual({ errors: [{ code }] })
    },
  )
})
