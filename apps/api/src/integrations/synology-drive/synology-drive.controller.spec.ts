import { EventEmitter, once } from "node:events"
import {
  createServer,
  type IncomingHttpHeaders,
  type ServerResponse,
} from "node:http"
import type { AddressInfo } from "node:net"
import { type INestApplication, ValidationPipe } from "@nestjs/common"
import { APP_FILTER, APP_GUARD } from "@nestjs/core"
import { JwtService } from "@nestjs/jwt"
import { Test } from "@nestjs/testing"
import { ObokuErrorCode } from "@oboku/shared"
import request from "supertest"
import type { App } from "supertest/types.js"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest"
import { InstanceConfigService } from "../../admin/instance-config/instance-config.service.js"
import { AuthGuard, type TokenPayload } from "../../auth/auth.guard.js"
import { SecretsService } from "../../config/SecretsService.js"
import { ProxiedDownloadUsagePostgresService } from "../../features/postgres/proxied-download-usage-postgres.service.js"
import { ObokuErrorFilter } from "../../http/obokuErrorFilter.js"
import { createNonPublicAddressError } from "../../http/publicAddress.js"
import { RemoteRequestError } from "../../http/remoteRequestError.js"
import { setPrivateNetworkRequestsAllowed } from "../../http/userAddressAgents.js"
import { ProxiedDownloadQuotaService } from "../../quotas/proxied-download-quota.service.js"
import { SynologyDriveController } from "./synology-drive.controller.js"

const { signInSynologyDrive } = vi.hoisted(function createSynologySpies() {
  return { signInSynologyDrive: vi.fn() }
})

vi.mock("./client.js", async function mockSynologySignIn(importOriginal) {
  return {
    ...(await importOriginal<typeof import("./client.js")>()),
    signInSynologyDrive,
  }
})

type DsmParams = Record<string, string>

const isPortAddress = (
  address: string | AddressInfo | null,
): address is AddressInfo => typeof address === "object" && address !== null

function answerJson(response: ServerResponse, payload: unknown) {
  response.writeHead(200, { "content-type": "application/json" })
  response.end(JSON.stringify(payload))
}

/**
 * A NAS on 127.0.0.1 that gives every request to `answer`. It records the
 * query and headers of each request, and closes when the test finishes.
 */
async function startNas(
  answer: (params: DsmParams, response: ServerResponse) => void,
) {
  const receiveRequest =
    vi.fn<(params: DsmParams, headers: IncomingHttpHeaders) => void>()

  const server = createServer(function answerAsDsm(request, response) {
    const params = Object.fromEntries(
      new URL(request.url ?? "", "http://nas").searchParams,
    )

    receiveRequest(params, request.headers)
    answer(params, response)
  }).listen(0, "127.0.0.1")

  onTestFinished(async function closeServer() {
    server.closeAllConnections()
    server.close()
    await once(server, "close")
  })

  await once(server, "listening")

  const address = server.address()

  if (!isPortAddress(address)) throw new Error("Not listening on a port")

  return { url: `http://127.0.0.1:${address.port}`, receiveRequest }
}

const READER_SESSION = "reader-session"

const readerTokenPayload: TokenPayload = {
  name: "reader@example.com",
  sub: "reader@example.com",
  userId: 1,
  "couchdb.roles": [],
}

const NAS_CONNECTION = {
  url: "https://nas.example.com:5001",
  username: "reader",
  providerCredentials: { password: "dsm-password" },
  allowSelfSigned: true,
}

const DSM_SESSION_ID = "dsm-session-id"

const BOOK_BYTES = "epub bytes"

const BOOK_ITEM = {
  file_id: "8",
  name: "Book.epub",
  display_path: "/mydrive/Books/Book.epub",
  size: BOOK_BYTES.length,
  type: "file",
}

const BOOK_BROWSE_ITEM = {
  fileId: "8",
  hasChildren: false,
  id: "file:8",
  name: "Book.epub",
  path: "/mydrive/Books/Book.epub",
  type: "file",
}

/**
 * A NAS that lists `item` in every folder, reads it and downloads it as
 * `BOOK_BYTES`, with their length unless `statesDownloadLength` is false. It
 * answers each other request with `filesAnswer` when given.
 */
function startNasWithBook({
  item = BOOK_ITEM,
  statesDownloadLength = true,
  filesAnswer,
}: {
  item?: Record<string, unknown>
  statesDownloadLength?: boolean
  filesAnswer?: unknown
} = {}) {
  return startNas(function answerFilesRequest(params, response) {
    if (params.method === "download") {
      response.writeHead(200, {
        "content-type": "application/epub+zip",
        ...(statesDownloadLength && { "content-length": BOOK_BYTES.length }),
      })
      response.end(BOOK_BYTES)

      return
    }

    const listAnswer = { success: true, data: { items: [item], total: 1 } }
    const getAnswer = { success: true, data: item }

    answerJson(
      response,
      filesAnswer ?? (params.method === "list" ? listAnswer : getAnswer),
    )
  })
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

describe("SynologyDriveController", () => {
  let app: INestApplication<App>
  const reserveWithinQuotas = vi.fn()
  const adjust = vi.fn()

  const signInToNas = (body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post("/connectors/synology-drive/sign-in")
      .set("Authorization", `Bearer ${READER_SESSION}`)
      .send(body)

  beforeEach(async () => {
    signInSynologyDrive.mockResolvedValue({ sid: DSM_SESSION_ID })
    reserveWithinQuotas.mockResolvedValue("reserved")
    adjust.mockResolvedValue(undefined)

    const module = await Test.createTestingModule({
      controllers: [SynologyDriveController],
      providers: [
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

  it("signs in to the NAS of the connector the app sends, and answers the session's id", async () => {
    const response = await signInToNas(NAS_CONNECTION)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ sid: DSM_SESSION_ID })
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

  describe("with a NAS on a private network", () => {
    const postToRoute = (route: string, body: Record<string, unknown>) =>
      request(app.getHttpServer())
        .post(`/connectors/synology-drive/${route}`)
        .set("Authorization", `Bearer ${READER_SESSION}`)
        .send(body)

    const toSessionBody = (nasUrl: string) => ({
      url: nasUrl,
      sid: DSM_SESSION_ID,
      allowSelfSigned: true,
    })

    beforeEach(() => {
      setPrivateNetworkRequestsAllowed(true)
    })

    afterEach(() => {
      setPrivateNetworkRequestsAllowed(false)
    })

    it("lists a folder of the NAS with the session the app sends", async () => {
      const nas = await startNasWithBook()

      const response = await postToRoute("files/list", {
        ...toSessionBody(nas.url),
        nodeId: "folder:7",
      })

      expect(response.status).toBe(200)
      expect(response.body).toEqual({ items: [BOOK_BROWSE_ITEM] })
      expect(nas.receiveRequest.mock.calls.map(([params]) => params)).toEqual([
        expect.objectContaining({
          method: "list",
          path: "id:7",
          _sid: DSM_SESSION_ID,
        }),
      ])
    })

    it("reads one file of the NAS with the session the app sends", async () => {
      const nas = await startNasWithBook()

      const response = await postToRoute("files/get", {
        ...toSessionBody(nas.url),
        fileId: "8",
      })

      expect(response.status).toBe(200)
      expect(response.body).toEqual(BOOK_BROWSE_ITEM)
      expect(nas.receiveRequest).toHaveBeenCalledWith(
        expect.objectContaining({ method: "get", _sid: DSM_SESSION_ID }),
        expect.anything(),
      )
    })

    it("answers 400, as to a refused sign-in, when the NAS ended the session", async () => {
      const nas = await startNasWithBook({
        filesAnswer: { success: false, error: { code: 119 } },
      })

      const response = await postToRoute("files/list", {
        ...toSessionBody(nas.url),
        nodeId: "root:my-drive",
      })

      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        errors: [
          { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED },
        ],
      })
    })

    it("answers 404 when Synology Drive cannot read the file", async () => {
      const nas = await startNasWithBook({
        filesAnswer: { success: false, error: { code: 1002 } },
      })

      const response = await postToRoute("files/get", {
        ...toSessionBody(nas.url),
        fileId: "8",
      })

      expect(response.status).toBe(404)
      expect(response.body).toEqual({
        errors: [{ code: ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND }],
      })
    })

    it("answers 400 to a node that is no folder, reaching no NAS", async () => {
      const nas = await startNasWithBook()

      const response = await postToRoute("files/list", {
        ...toSessionBody(nas.url),
        nodeId: "file:8",
      })

      expect(response.status).toBe(400)
      expect(nas.receiveRequest).not.toHaveBeenCalled()
    })

    it("answers 400 to a request without a session, reaching no NAS", async () => {
      const nas = await startNasWithBook()

      const response = await postToRoute("files/get", {
        url: nas.url,
        fileId: "8",
      })

      expect(response.status).toBe(400)
      expect(nas.receiveRequest).not.toHaveBeenCalled()
    })

    it("downloads a file of the NAS in one request with the session the app sends, reserving the length the download states on the reader's quota", async () => {
      const nas = await startNasWithBook()

      const response = await postToRoute("files/download", {
        ...toSessionBody(nas.url),
        fileId: "8",
      }).responseType("blob")

      expect(response.status).toBe(200)
      expect(response.body.toString()).toBe(BOOK_BYTES)
      expect(nas.receiveRequest).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ method: "download", _sid: DSM_SESSION_ID }),
        expect.objectContaining({ "accept-encoding": "identity" }),
      )
      expect(reserveWithinQuotas).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: readerTokenPayload.userId,
          bytes: BOOK_BYTES.length,
        }),
      )
    })

    it("reads the item with the session and reserves the size it states when the NAS's download states no length", async () => {
      const nas = await startNasWithBook({ statesDownloadLength: false })

      const response = await postToRoute("files/download", {
        ...toSessionBody(nas.url),
        fileId: "8",
      }).responseType("blob")

      expect(response.status).toBe(200)
      expect(response.body.toString()).toBe(BOOK_BYTES)
      expect(nas.receiveRequest).toHaveBeenLastCalledWith(
        expect.objectContaining({ method: "get", _sid: DSM_SESSION_ID }),
        expect.anything(),
      )
      expect(reserveWithinQuotas).toHaveBeenCalledWith(
        expect.objectContaining({ bytes: BOOK_ITEM.size }),
      )
    })

    it("answers 400 when the NAS's download states no length and the item read finds the session ended, reserving nothing", async () => {
      const nas = await startNasWithBook({
        statesDownloadLength: false,
        filesAnswer: { success: false, error: { code: 119 } },
      })

      const response = await postToRoute("files/download", {
        ...toSessionBody(nas.url),
        fileId: "8",
      })

      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        errors: [
          { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED },
        ],
      })
      expect(reserveWithinQuotas).not.toHaveBeenCalled()
    })

    it("answers 502 when the NAS drops a download that states no length while the item is read, reserving nothing", async () => {
      const itemReads = new EventEmitter()
      const nas = await startNas(
        function dropDownloadOnItemRead(params, response) {
          if (params.method !== "download") {
            itemReads.emit("read")

            return
          }

          response.writeHead(200, { "content-type": "application/epub+zip" })
          response.write("epub")
          void once(itemReads, "read").then(function dropDownload() {
            response.destroy()
          })
        },
      )

      const response = await postToRoute("files/download", {
        ...toSessionBody(nas.url),
        fileId: "8",
      })

      expect(response.status).toBe(502)
      expect(response.body).toEqual({
        errors: [
          { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE },
        ],
      })
      expect(reserveWithinQuotas).not.toHaveBeenCalled()
    })

    it("answers 502 once the NAS sends more than the size the item states", async () => {
      const nas = await startNasWithBook({
        item: { ...BOOK_ITEM, size: 4 },
        statesDownloadLength: false,
      })

      const response = await postToRoute("files/download", {
        ...toSessionBody(nas.url),
        fileId: "8",
      })

      expect(response.status).toBe(502)
      expect(response.body).toEqual({
        errors: [
          { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE },
        ],
      })
    })

    it("answers 502 with a code when neither the item nor the download states a size, reserving nothing", async () => {
      const nas = await startNasWithBook({
        item: { ...BOOK_ITEM, size: undefined },
        statesDownloadLength: false,
      })

      const response = await postToRoute("files/download", {
        ...toSessionBody(nas.url),
        fileId: "8",
      })

      expect(response.status).toBe(502)
      expect(response.body).toEqual({
        errors: [{ code: ObokuErrorCode.ERROR_PROXIED_DOWNLOAD_SIZE_UNKNOWN }],
      })
      expect(reserveWithinQuotas).not.toHaveBeenCalled()
    })

    it("answers 429 with the quota's error code once the download would pass a quota", async () => {
      reserveWithinQuotas.mockResolvedValue("quota-reached")
      const nas = await startNasWithBook()

      const response = await postToRoute("files/download", {
        ...toSessionBody(nas.url),
        fileId: "8",
      })

      expect(response.status).toBe(429)
      expect(response.body).toEqual({
        errors: [{ code: ObokuErrorCode.ERROR_PROXIED_DOWNLOAD_QUOTA_REACHED }],
      })
    })
  })
})
