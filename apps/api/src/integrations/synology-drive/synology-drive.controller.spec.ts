import { type INestApplication, ValidationPipe } from "@nestjs/common"
import { APP_FILTER, APP_GUARD } from "@nestjs/core"
import { JwtService } from "@nestjs/jwt"
import { Test } from "@nestjs/testing"
import { ObokuErrorCode } from "@oboku/shared"
import request from "supertest"
import type { App } from "supertest/types.js"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AuthGuard, type TokenPayload } from "../../auth/auth.guard.js"
import { SecretsService } from "../../config/SecretsService.js"
import { ObokuErrorFilter } from "../../http/obokuErrorFilter.js"
import { createNonPublicAddressError } from "../../http/publicAddress.js"
import { RemoteRequestError } from "../../http/remoteRequestError.js"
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

  const signInToNas = (body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post("/connectors/synology-drive/sign-in")
      .set("Authorization", `Bearer ${READER_SESSION}`)
      .send(body)

  beforeEach(async () => {
    signInSynologyDrive.mockResolvedValue({ sid: "dsm-session-id" })

    const module = await Test.createTestingModule({
      controllers: [SynologyDriveController],
      providers: [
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
