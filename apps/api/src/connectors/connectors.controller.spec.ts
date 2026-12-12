import { type INestApplication, ValidationPipe } from "@nestjs/common"
import { APP_FILTER, APP_GUARD } from "@nestjs/core"
import { JwtService } from "@nestjs/jwt"
import { Test } from "@nestjs/testing"
import { ObokuErrorCode } from "@oboku/shared"
import request from "supertest"
import type { App } from "supertest/types.js"
import type { FileStat } from "webdav"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { InstanceConfigService } from "../admin/instance-config/instance-config.service.js"
import { AuthGuard, type TokenPayload } from "../auth/auth.guard.js"
import { SecretsService } from "../config/SecretsService.js"
import { ProxiedDownloadUsagePostgresService } from "../features/postgres/proxied-download-usage-postgres.service.js"
import { createNonPublicAddressError } from "../http/publicAddress.js"
import { createStatusFailure } from "../http/remoteRequestError.js"
import {
  allowServers,
  forgetAllowedServers,
  startServer,
} from "../plugins/opds/catalog.fixture.js"
import { ProxiedDownloadQuotaService } from "../quotas/proxied-download-quota.service.js"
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

const NAS_PATH =
  "/webapi/entry.cgi?api=SYNO.SynologyDrive.Files&method=list&_sid=nas-session"
const NAS_LIST = JSON.stringify({ data: { items: [] }, success: true })
const JSON_HEADERS = { "content-type": "application/json" }
const MAX_UNSTATED_ANSWER_BYTES = 5 * 1024 * 1024

describe("ConnectorsController", () => {
  let app: INestApplication<App>

  const reserveWithinQuotas = vi.fn()
  const adjust = vi.fn()

  const listDirectory = (body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post("/connectors/webdav/directory")
      .set("Authorization", `Bearer ${READER_SESSION}`)
      .send(body)

  const listBooksDirectory = () =>
    listDirectory({ ...KOOFR_CONNECTION, path: "/Books" })

  beforeEach(async () => {
    listWebdavDirectory.mockResolvedValue([BOOKS_DIRECTORY, DUNE_FILE])
    reserveWithinQuotas.mockResolvedValue("reserved")
    adjust.mockResolvedValue(undefined)

    const module = await Test.createTestingModule({
      controllers: [ConnectorsController],
      providers: [
        ConnectorsService,
        ProxiedDownloadQuotaService,
        {
          provide: ProxiedDownloadUsagePostgresService,
          useValue: { reserveWithinQuotas, adjust },
        },
        {
          provide: InstanceConfigService,
          useValue: {
            getConfig: () => ({
              value: {
                proxiedDownloadBytesMaxPerMonth: 500 * 1000 ** 3,
                proxiedDownloadUserQuota: { type: "percentage", percent: 5 },
              },
            }),
          },
        },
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

  describe("the proxy", () => {
    afterEach(forgetAllowedServers)

    const proxy = (body: Record<string, unknown>) =>
      request(app.getHttpServer())
        .post("/connectors/proxy")
        .set("Authorization", `Bearer ${READER_SESSION}`)
        .send(body)

    const startNas = async (
      route: Parameters<typeof startServer>[0][string],
    ) => {
      const nas = await startServer({ [NAS_PATH]: route })
      allowServers(nas)

      return { nas, url: `${nas.origin}${NAS_PATH}` }
    }

    it("answers with the server's answer to a GET of the address, asked for uncompressed, and reserves the length it states", async () => {
      const { nas, url } = await startNas({
        headers: {
          ...JSON_HEADERS,
          "content-length": String(NAS_LIST.length),
        },
        body: NAS_LIST,
      })

      const response = await proxy({ url })

      expect(response.status).toBe(200)
      expect(response.headers["content-type"]).toBe("application/json")
      expect(JSON.parse(response.text)).toEqual(JSON.parse(NAS_LIST))
      expect(nas.onRequest.mock.calls).toEqual([
        [{ path: NAS_PATH, authorization: undefined }],
      ])
      expect(nas.onRequestHeaders).toHaveBeenCalledWith(
        expect.objectContaining({ "accept-encoding": "identity" }),
      )
      expect(reserveWithinQuotas).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 1, bytes: NAS_LIST.length }),
      )
    })

    it("passes on an answer that states no size, reserving 5 MiB and giving back what it did not send", async () => {
      const { url } = await startNas({ headers: JSON_HEADERS, body: NAS_LIST })

      const response = await proxy({ url })

      expect(response.status).toBe(200)
      expect(JSON.parse(response.text)).toEqual(JSON.parse(NAS_LIST))
      expect(reserveWithinQuotas).toHaveBeenCalledWith(
        expect.objectContaining({ bytes: MAX_UNSTATED_ANSWER_BYTES }),
      )
      await vi.waitFor(() =>
        expect(adjust).toHaveBeenCalledWith(
          expect.objectContaining({
            bytes: NAS_LIST.length - MAX_UNSTATED_ANSWER_BYTES,
          }),
        ),
      )
    })

    it("cuts an answer that states no size once it passes 5 MiB", async () => {
      const { url } = await startNas({
        headers: JSON_HEADERS,
        body: "x".repeat(MAX_UNSTATED_ANSWER_BYTES + 1),
      })

      await expect(proxy({ url }).responseType("blob")).rejects.toThrow(
        "aborted",
      )
    })

    it.each([
      [404, 404, ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND],
      [401, 400, ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED],
      [403, 400, ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED],
      [500, 502, ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE],
    ])(
      "answers a server's %i with %i and its code, reserving nothing",
      async (serverStatus, routeStatus, code) => {
        const { url } = await startNas({ status: serverStatus })

        const response = await proxy({ url })

        expect(response.status).toBe(routeStatus)
        expect(response.body).toEqual({ errors: [{ code }] })
        expect(reserveWithinQuotas).not.toHaveBeenCalled()
      },
    )

    it("answers 429 with the quota's error code once the answer would pass a quota", async () => {
      reserveWithinQuotas.mockResolvedValue("quota-reached")
      const { url } = await startNas({
        headers: {
          ...JSON_HEADERS,
          "content-length": String(NAS_LIST.length),
        },
        body: NAS_LIST,
      })

      const response = await proxy({ url })

      expect(response.status).toBe(429)
      expect(response.body).toEqual({
        errors: [{ code: ObokuErrorCode.ERROR_PROXIED_DOWNLOAD_QUOTA_REACHED }],
      })
    })

    it("answers 400 for an address the instance does not reach, reaching no server", async () => {
      const nas = await startServer({ [NAS_PATH]: { body: NAS_LIST } })

      const response = await proxy({ url: `${nas.origin}${NAS_PATH}` })

      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        errors: [{ code: ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED }],
      })
      expect(nas.onRequest).not.toHaveBeenCalled()
    })

    it.each(["file:///etc/passwd", "nas.example.com/webapi/entry.cgi"])(
      "refuses %s as an address, reaching no server",
      async (url) => {
        const response = await proxy({ url })

        expect(response.status).toBe(400)
        expect(reserveWithinQuotas).not.toHaveBeenCalled()
      },
    )

    it("answers 401 without a session, reaching no server", async () => {
      const { nas, url } = await startNas({ body: NAS_LIST })

      const response = await request(app.getHttpServer())
        .post("/connectors/proxy")
        .send({ url })

      expect(response.status).toBe(401)
      expect(nas.onRequest).not.toHaveBeenCalled()
    })
  })
})
