import { type INestApplication, ValidationPipe } from "@nestjs/common"
import { APP_FILTER, APP_GUARD } from "@nestjs/core"
import { JwtService } from "@nestjs/jwt"
import { Test } from "@nestjs/testing"
import { ObokuErrorCode } from "@oboku/shared"
import { inspect } from "node:util"
import { BehaviorSubject } from "rxjs"
import request from "supertest"
import type { App } from "supertest/types.js"
import {
  type InstanceConfig,
  InstanceConfigService,
} from "../../admin/instance-config/instance-config.service.js"
import { AuthGuard, type TokenPayload } from "../../auth/auth.guard.js"
import { SecretsService } from "../../config/SecretsService.js"
import { AtRestCipher } from "../../crypto/at-rest-cipher.js"
import type { SourceConnectionPostgresEntity } from "../../features/postgres/entities.js"
import { SourceConnectionPostgresService } from "../../features/postgres/source-connection-postgres.service.js"
import { NotificationsService } from "../../notifications/notifications.service.js"
import {
  createConnectionStore,
  toConnectionRowKey,
} from "../../source-connections/source-connection-store.fixture.js"
import { SourceConnectionsService } from "../../source-connections/source-connections.service.js"
import { GoogleConnectionController } from "./google-connection.controller.js"
import { GoogleConnectionService } from "./google-connection.service.js"
import { ObokuErrorFilter } from "../../http/obokuErrorFilter.js"

const {
  createOAuth2Client,
  getToken,
  verifyIdToken,
  setCredentials,
  refreshAccessToken,
} = vi.hoisted(function createGoogleClientSpies() {
  return {
    createOAuth2Client: vi.fn(),
    getToken: vi.fn(),
    verifyIdToken: vi.fn(),
    setCredentials: vi.fn(),
    refreshAccessToken: vi.fn(),
  }
})

vi.mock("google-auth-library", async (importOriginal) => ({
  ...(await importOriginal()),
  OAuth2Client: function FakeOAuth2Client(options: unknown) {
    createOAuth2Client(options)

    return { getToken, verifyIdToken, setCredentials, refreshAccessToken }
  },
}))

const READER_ID = 1
const READER_SESSION = "reader-session"
const OTHER_READER_SESSION = "other-reader-session"

const toTokenPayload = (email: string, userId: number): TokenPayload => ({
  name: email,
  sub: email,
  userId,
  "couchdb.roles": [],
})

const SESSION_PAYLOADS = new Map([
  [READER_SESSION, toTokenPayload("reader@example.com", READER_ID)],
  [OTHER_READER_SESSION, toTokenPayload("other@example.com", 2)],
])

const CLIENT_ID = "123-oboku.apps.googleusercontent.com"
const CLIENT_SECRET = "client-secret"
const CODE = "4/authorization-code"
const REFRESH_TOKEN = "1//refresh-token"
const ID_TOKEN = "id-token"
const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file"
const EMAIL_SCOPE = "https://www.googleapis.com/auth/userinfo.email"
const GRANTED_SCOPE = `openid ${DRIVE_FILE_SCOPE} ${EMAIL_SCOPE}`
const GOOGLE_ACCOUNT = { sub: "google-sub", email: "reader@gmail.com" }

const READER_GOOGLE_ROW_KEY = toConnectionRowKey({
  userId: READER_ID,
  provider: "google",
  accountId: GOOGLE_ACCOUNT.sub,
})

const CONFIG: InstanceConfig = {
  version: 2,
  serverSync: { enabled: false, credentials: null, sources: [] },
  googleClientId: CLIENT_ID,
  googleApiKey: "api-key",
  googleClientSecret: CLIENT_SECRET,
  showDisabledPlugins: false,
  fileDownloadMaxSizeBytes: 1,
  allowPrivateNetworkRequests: false,
  privateNetworkAllowedHosts: [],
  opdsServersMaxPerUser: 10,
  proxiedDownloadBytesMaxPerMonth: 1,
  proxiedDownloadUserQuota: { type: "percentage", percent: 5 },
}

const CONNECTION_METHODS: Array<"get" | "put" | "delete"> = [
  "get",
  "put",
  "delete",
]

const grantTokens = (tokens: Record<string, unknown>) => {
  getToken.mockResolvedValue({ tokens, res: null })
}

const FRESH_ACCESS_TOKEN = "ya29.fresh-access-token"
const FRESH_TOKEN_LIFETIME_SECONDS = 3599

const createFreshTokenExpiry = () =>
  Date.now() + FRESH_TOKEN_LIFETIME_SECONDS * 1000

const CODE_EXCHANGE_FORM = { code: CODE, client_secret: CLIENT_SECRET }
const REFRESH_FORM = {
  refresh_token: REFRESH_TOKEN,
  client_secret: CLIENT_SECRET,
}

/** What gaxios rejects with when Google's token endpoint refuses the form it sent. */
const createGoogleRefusal = ({
  oauthError,
  status,
  form,
}: {
  oauthError: string
  status: number
  form: Record<string, string>
}) =>
  Object.assign(new Error(oauthError), {
    config: { data: new URLSearchParams(form) },
    response: { status, data: { error: oauthError } },
  })

describe("GoogleConnectionController", () => {
  let app: INestApplication<App>
  let rows: Map<string, SourceConnectionPostgresEntity>
  let instanceConfig: BehaviorSubject<InstanceConfig>
  let sourceConnectionsService: SourceConnectionsService
  let googleConnectionService: GoogleConnectionService
  const sendConnectionLostNotification = vi.fn()

  const getConnection = (session = READER_SESSION) =>
    request(app.getHttpServer())
      .get("/provider-connections/google")
      .set("Authorization", `Bearer ${session}`)

  const connect = (body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .put("/provider-connections/google")
      .set("Authorization", `Bearer ${READER_SESSION}`)
      .send(body)

  const disconnect = (session = READER_SESSION) =>
    request(app.getHttpServer())
      .delete("/provider-connections/google")
      .set("Authorization", `Bearer ${session}`)

  const mintAccessToken = (session = READER_SESSION) =>
    request(app.getHttpServer())
      .post("/provider-connections/google/access-token")
      .set("Authorization", `Bearer ${session}`)

  beforeEach(async () => {
    createOAuth2Client.mockReset()
    getToken.mockReset()
    verifyIdToken.mockReset()
    setCredentials.mockReset()
    refreshAccessToken.mockReset()
    sendConnectionLostNotification.mockReset()
    refreshAccessToken.mockResolvedValue({
      credentials: {
        access_token: FRESH_ACCESS_TOKEN,
        expiry_date: createFreshTokenExpiry(),
        scope: GRANTED_SCOPE,
        refresh_token: REFRESH_TOKEN,
      },
      res: null,
    })
    grantTokens({
      access_token: "access-token",
      refresh_token: REFRESH_TOKEN,
      id_token: ID_TOKEN,
      scope: GRANTED_SCOPE,
    })
    verifyIdToken.mockResolvedValue({ getPayload: () => GOOGLE_ACCOUNT })

    const connectionStore = createConnectionStore()
    rows = connectionStore.rows
    instanceConfig = new BehaviorSubject(CONFIG)

    const module = await Test.createTestingModule({
      controllers: [GoogleConnectionController],
      providers: [
        GoogleConnectionService,
        SourceConnectionsService,
        AtRestCipher,
        {
          provide: SourceConnectionPostgresService,
          useValue: connectionStore.store,
        },
        {
          provide: InstanceConfigService,
          useValue: { getConfig: () => instanceConfig },
        },
        {
          provide: NotificationsService,
          useValue: { sendConnectionLostNotification },
        },
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_FILTER, useClass: ObokuErrorFilter },
        {
          provide: JwtService,
          useValue: {
            verifyAsync: async (token: string) => {
              const payload = SESSION_PAYLOADS.get(token)

              if (!payload) throw new Error("no session")

              return payload
            },
          },
        },
        {
          provide: SecretsService,
          useValue: {
            getJwtPublicKey: async () => "public key",
            getJwtPrivateKey: async () => "private key",
          },
        },
      ],
    }).compile()

    app = module.createNestApplication()
    app.useGlobalPipes(new ValidationPipe())
    await app.init()

    sourceConnectionsService = module.get(SourceConnectionsService)
    googleConnectionService = module.get(GoogleConnectionService)
  })

  afterEach(async () => {
    await app.close()
  })

  it("answers no connection before the user connects", async () => {
    const response = await getConnection()

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ connection: null })
  })

  it("exchanges the code with the web app's client and keeps the refresh token, encrypted", async () => {
    const response = await connect({ code: CODE })

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      connection: {
        accountName: GOOGLE_ACCOUNT.email,
        connectedAt: expect.any(String),
      },
    })
    expect(createOAuth2Client).toHaveBeenCalledWith({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      redirectUri: "postmessage",
    })
    expect(getToken).toHaveBeenCalledWith(CODE)
    expect(verifyIdToken).toHaveBeenCalledWith({
      idToken: ID_TOKEN,
      audience: CLIENT_ID,
    })

    const stored = rows.get(READER_GOOGLE_ROW_KEY)

    expect(stored).toMatchObject({
      account_id: GOOGLE_ACCOUNT.sub,
      account_name: GOOGLE_ACCOUNT.email,
      scopes: GRANTED_SCOPE.split(" "),
    })
    expect(JSON.stringify(stored)).not.toContain(REFRESH_TOKEN)
    await expect(
      sourceConnectionsService.getCredentials({
        userId: READER_ID,
        provider: "google",
        accountId: GOOGLE_ACCOUNT.sub,
      }),
    ).resolves.toEqual({ refreshToken: REFRESH_TOKEN })

    const connection = await getConnection()

    expect(connection.body).toEqual(response.body)
  })

  it.each([
    { missingSetting: "client id", config: { googleClientId: undefined } },
    {
      missingSetting: "client secret",
      config: { googleClientSecret: undefined },
    },
  ])("refuses to connect without the $missingSetting", async ({ config }) => {
    instanceConfig.next({ ...CONFIG, ...config })

    const response = await connect({ code: CODE })

    expect(response.status).toBe(400)
    expect(response.body.errors).toEqual([
      { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_CONFIGURED },
    ])
    expect(getToken).not.toHaveBeenCalled()
  })

  it("refuses a code Google does not accept", async () => {
    getToken.mockRejectedValue(
      createGoogleRefusal({
        oauthError: "invalid_grant",
        status: 400,
        form: CODE_EXCHANGE_FORM,
      }),
    )

    const response = await connect({ code: CODE })

    expect(response.status).toBe(400)
    expect(response.body.errors).toEqual([
      { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_CODE_REFUSED },
    ])
    expect(rows.size).toBe(0)
  })

  it("keeps the code and the client secret out of the error of a failed exchange", async () => {
    getToken.mockRejectedValue(
      createGoogleRefusal({
        oauthError: "invalid_client",
        status: 401,
        form: CODE_EXCHANGE_FORM,
      }),
    )

    const error = await googleConnectionService
      .connect({ userId: READER_ID, code: CODE })
      .catch(function captureFailure(failure: unknown) {
        return failure
      })
    const inspected = inspect(error, { depth: Number.POSITIVE_INFINITY })

    expect(error).toBeInstanceOf(Error)
    expect(inspected).toContain("invalid_client")
    expect(inspected).not.toContain(CODE)
    expect(inspected).not.toContain(CLIENT_SECRET)
    expect(rows.size).toBe(0)
  })

  it("keeps the ID token out of the error when it does not verify", async () => {
    verifyIdToken.mockRejectedValue(
      new Error(`Invalid token signature: ${ID_TOKEN}`),
    )

    const error = await googleConnectionService
      .connect({ userId: READER_ID, code: CODE })
      .catch(function captureFailure(failure: unknown) {
        return failure
      })

    expect(error).toBeInstanceOf(Error)
    expect(inspect(error, { depth: Number.POSITIVE_INFINITY })).not.toContain(
      ID_TOKEN,
    )
    expect(rows.size).toBe(0)
  })

  it.each([
    {
      missingScope: "drive.file",
      tokens: {
        refresh_token: REFRESH_TOKEN,
        id_token: ID_TOKEN,
        scope: `openid ${EMAIL_SCOPE}`,
      },
    },
    {
      missingScope: "openid",
      tokens: {
        refresh_token: REFRESH_TOKEN,
        scope: `${DRIVE_FILE_SCOPE} ${EMAIL_SCOPE}`,
      },
    },
  ])("refuses a grant without the $missingScope scope", async ({ tokens }) => {
    grantTokens(tokens)

    const response = await connect({ code: CODE })

    expect(response.status).toBe(400)
    expect(response.body.errors).toEqual([
      { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SCOPE_NOT_GRANTED },
    ])
    expect(rows.size).toBe(0)
  })

  it("refuses an account whose ID token has no email", async () => {
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({ sub: GOOGLE_ACCOUNT.sub }),
    })

    const response = await connect({ code: CODE })

    expect(response.status).toBe(400)
    expect(response.body.errors).toEqual([
      { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SCOPE_NOT_GRANTED },
    ])
    expect(rows.size).toBe(0)
  })

  it("refuses an exchange without a refresh token and keeps the current connection", async () => {
    await connect({ code: CODE })
    grantTokens({ id_token: ID_TOKEN, scope: GRANTED_SCOPE })

    const response = await connect({ code: "4/another-code" })

    expect(response.status).toBe(400)
    expect(response.body.errors).toEqual([
      { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NO_REFRESH_TOKEN },
    ])
    await expect(
      sourceConnectionsService.getCredentials({
        userId: READER_ID,
        provider: "google",
        accountId: GOOGLE_ACCOUNT.sub,
      }),
    ).resolves.toEqual({ refreshToken: REFRESH_TOKEN })
  })

  it("asks for a code", async () => {
    const response = await connect({})

    expect(response.status).toBe(400)
    expect(getToken).not.toHaveBeenCalled()
  })

  it("deletes the stored token without calling Google", async () => {
    await connect({ code: CODE })
    createOAuth2Client.mockReset()

    const response = await disconnect()

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ ok: true })
    expect(rows.size).toBe(0)
    expect(createOAuth2Client).not.toHaveBeenCalled()
    expect((await getConnection()).body).toEqual({ connection: null })
    expect(sendConnectionLostNotification).not.toHaveBeenCalled()
  })

  it("keeps each user's connection to themselves", async () => {
    await connect({ code: CODE })

    expect((await getConnection(OTHER_READER_SESSION)).body).toEqual({
      connection: null,
    })

    await disconnect(OTHER_READER_SESSION)

    expect((await getConnection()).body.connection).toMatchObject({
      accountName: GOOGLE_ACCOUNT.email,
    })
  })

  it("replaces the connection when the user connects another Google account", async () => {
    const workAccount = { sub: "work-sub", email: "reader@work.example" }

    await connect({ code: CODE })
    grantTokens({
      refresh_token: "1//work-refresh-token",
      id_token: ID_TOKEN,
      scope: GRANTED_SCOPE,
    })
    verifyIdToken.mockResolvedValue({ getPayload: () => workAccount })

    const response = await connect({ code: "4/work-code" })

    expect(response.status).toBe(200)
    expect([...rows.values()]).toEqual([
      expect.objectContaining({
        account_id: workAccount.sub,
        account_name: workAccount.email,
      }),
    ])
    expect((await getConnection()).body.connection).toMatchObject({
      accountName: workAccount.email,
    })
    await expect(
      sourceConnectionsService.getCredentials({
        userId: READER_ID,
        provider: "google",
        accountId: workAccount.sub,
      }),
    ).resolves.toEqual({ refreshToken: "1//work-refresh-token" })
  })

  it.each(CONNECTION_METHODS)(
    "answers %s only for a signed-in user",
    async (method) => {
      const response = await request(app.getHttpServer())
        [method]("/provider-connections/google")
        .send({ code: CODE })

      expect(response.status).toBe(401)
      expect(getToken).not.toHaveBeenCalled()
      expect(rows.size).toBe(0)
    },
  )

  describe("access token", () => {
    it("mints one from the stored refresh token, and keeps it out of caches", async () => {
      await connect({ code: CODE })
      createOAuth2Client.mockClear()

      const response = await mintAccessToken()

      expect(response.status).toBe(201)
      expect(response.body).toEqual({
        accessToken: FRESH_ACCESS_TOKEN,
        expiresIn: expect.any(Number),
        scopes: GRANTED_SCOPE.split(" "),
      })
      expect(response.body.expiresIn).toBeGreaterThan(
        FRESH_TOKEN_LIFETIME_SECONDS - 60,
      )
      expect(response.body.expiresIn).toBeLessThanOrEqual(
        FRESH_TOKEN_LIFETIME_SECONDS,
      )
      expect(response.headers["cache-control"]).toBe("no-store")
      expect(response.headers.pragma).toBe("no-cache")
      expect(createOAuth2Client).toHaveBeenCalledWith({
        clientId: CLIENT_ID,
        clientSecret: CLIENT_SECRET,
      })
      expect(setCredentials).toHaveBeenCalledWith({
        refresh_token: REFRESH_TOKEN,
      })
    })

    it("answers that no account is connected without calling Google", async () => {
      const response = await mintAccessToken()

      expect(response.status).toBe(400)
      expect(response.body.errors).toEqual([
        { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_FOUND },
      ])
      expect(refreshAccessToken).not.toHaveBeenCalled()
    })

    it("refuses to mint until the admin sets the client secret", async () => {
      await connect({ code: CODE })
      instanceConfig.next({ ...CONFIG, googleClientSecret: undefined })

      const response = await mintAccessToken()

      expect(response.status).toBe(400)
      expect(response.body.errors).toEqual([
        { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_CONFIGURED },
      ])
      expect(refreshAccessToken).not.toHaveBeenCalled()
      expect(rows.size).toBe(1)
    })

    it.each([
      {
        answered: "the scopes Google gives the access token",
        scope: DRIVE_FILE_SCOPE,
        scopes: [DRIVE_FILE_SCOPE],
      },
      {
        answered: "the granted scopes when Google states none",
        scope: undefined,
        scopes: GRANTED_SCOPE.split(" "),
      },
    ])("answers $answered", async ({ scope, scopes }) => {
      await connect({ code: CODE })
      refreshAccessToken.mockResolvedValueOnce({
        credentials: {
          access_token: FRESH_ACCESS_TOKEN,
          expiry_date: createFreshTokenExpiry(),
          scope,
        },
        res: null,
      })

      const response = await mintAccessToken()

      expect(response.body.scopes).toEqual(scopes)
    })

    it("mints only from the signed-in user's own connection", async () => {
      await connect({ code: CODE })

      const response = await mintAccessToken(OTHER_READER_SESSION)

      expect(response.body.errors).toEqual([
        { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_FOUND },
      ])
      expect(refreshAccessToken).not.toHaveBeenCalled()
      expect(rows.size).toBe(1)
    })

    it("keeps the connection when Google cannot be reached", async () => {
      await connect({ code: CODE })
      refreshAccessToken.mockRejectedValue(new Error("socket hang up"))

      const response = await mintAccessToken()

      expect(response.status).toBe(500)
      expect(rows.size).toBe(1)
    })

    it("drops a connection whose refresh token Google refuses, and notifies its user once", async () => {
      await connect({ code: CODE })
      refreshAccessToken.mockRejectedValue(
        createGoogleRefusal({
          oauthError: "invalid_grant",
          status: 400,
          form: REFRESH_FORM,
        }),
      )

      const response = await mintAccessToken()

      expect(response.status).toBe(400)
      expect(response.body.errors).toEqual([
        { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_LOST },
      ])
      expect(rows.size).toBe(0)
      expect(sendConnectionLostNotification.mock.calls).toEqual([
        [{ userId: READER_ID, source: "google" }],
      ])
    })

    it("answers that no account is connected when the user disconnects while Google refuses the refresh token", async () => {
      await connect({ code: CODE })
      refreshAccessToken.mockImplementationOnce(
        async function refuseOnceDisconnected() {
          await googleConnectionService.disconnect(READER_ID)

          throw createGoogleRefusal({
            oauthError: "invalid_grant",
            status: 400,
            form: REFRESH_FORM,
          })
        },
      )

      const response = await mintAccessToken()

      expect(response.body.errors).toEqual([
        { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_FOUND },
      ])
      expect(refreshAccessToken).toHaveBeenCalledTimes(1)
      expect(sendConnectionLostNotification).not.toHaveBeenCalled()
    })

    it("tries no other connection when the refused one is still the latest but was not deleted", async () => {
      await connect({ code: CODE })
      vi.spyOn(
        sourceConnectionsService,
        "disconnectIfUnchanged",
      ).mockResolvedValue(false)
      refreshAccessToken.mockRejectedValue(
        createGoogleRefusal({
          oauthError: "invalid_grant",
          status: 400,
          form: REFRESH_FORM,
        }),
      )

      const response = await mintAccessToken()

      expect(response.body.errors).toEqual([
        { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_LOST },
      ])
      expect(refreshAccessToken).toHaveBeenCalledTimes(1)
      expect(rows.size).toBe(1)
    })

    describe("when the user connects again while Google refuses the refresh token it replaces", () => {
      const reconnectedAt = new Date("2026-11-18T10:05:00.000Z")
      const refusal = createGoogleRefusal({
        oauthError: "invalid_grant",
        status: 400,
        form: REFRESH_FORM,
      })

      beforeEach(async () => {
        vi.useFakeTimers({ toFake: ["Date"] })
        vi.setSystemTime(new Date("2026-11-18T10:00:00.000Z"))
        await connect({ code: CODE })
        refreshAccessToken.mockImplementationOnce(
          async function refuseOnceConnectedAgain() {
            vi.setSystemTime(reconnectedAt)
            await googleConnectionService.connect({
              userId: READER_ID,
              code: CODE,
            })

            throw refusal
          },
        )
      })

      afterEach(() => {
        vi.useRealTimers()
      })

      it("keeps the new connection and mints from it", async () => {
        const response = await mintAccessToken()

        expect(response.status).toBe(201)
        expect(response.body.accessToken).toBe(FRESH_ACCESS_TOKEN)
        expect(refreshAccessToken).toHaveBeenCalledTimes(2)
        expect([...rows.values()].map(({ updated_at }) => updated_at)).toEqual([
          reconnectedAt,
        ])
        expect(sendConnectionLostNotification).not.toHaveBeenCalled()
      })

      it("answers that the connection is lost, and deletes the new one, when Google refuses it too", async () => {
        refreshAccessToken.mockRejectedValueOnce(refusal)

        const response = await mintAccessToken()

        expect(response.body.errors).toEqual([
          { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_LOST },
        ])
        expect(refreshAccessToken).toHaveBeenCalledTimes(2)
        expect(rows.size).toBe(0)
      })
    })

    it("keeps the connection when Google refuses the client rather than the token", async () => {
      await connect({ code: CODE })
      refreshAccessToken.mockRejectedValue(
        createGoogleRefusal({
          oauthError: "unauthorized_client",
          status: 400,
          form: REFRESH_FORM,
        }),
      )

      const response = await mintAccessToken()

      expect(response.status).toBe(500)
      expect(rows.size).toBe(1)
    })

    it("drops a connection whose credentials no longer decrypt", async () => {
      await connect({ code: CODE })
      const readerRow = rows.get(READER_GOOGLE_ROW_KEY)

      if (!readerRow) throw new Error("The connection was not saved")

      readerRow.encrypted_credentials = "1.no-longer-decrypts"

      const response = await mintAccessToken()

      expect(response.body.errors).toEqual([
        { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_LOST },
      ])
      expect(refreshAccessToken).not.toHaveBeenCalled()
      expect(rows.size).toBe(0)
      expect(sendConnectionLostNotification).not.toHaveBeenCalled()
    })

    it("keeps the connection, and the refresh token out of the error, when a refresh fails otherwise", async () => {
      await connect({ code: CODE })
      refreshAccessToken.mockRejectedValue(
        createGoogleRefusal({
          oauthError: "invalid_client",
          status: 401,
          form: REFRESH_FORM,
        }),
      )

      const error = await googleConnectionService
        .mintAccessToken(READER_ID)
        .catch(function captureFailure(failure: unknown) {
          return failure
        })
      const inspected = inspect(error, { depth: Number.POSITIVE_INFINITY })

      expect(error).toBeInstanceOf(Error)
      expect(inspected).toContain("invalid_client")
      expect(inspected).not.toContain(REFRESH_TOKEN)
      expect(inspected).not.toContain(CLIENT_SECRET)
      expect(rows.size).toBe(1)
    })

    it("answers only a signed-in user", async () => {
      const response = await request(app.getHttpServer()).post(
        "/provider-connections/google/access-token",
      )

      expect(response.status).toBe(401)
      expect(refreshAccessToken).not.toHaveBeenCalled()
    })

    describe("reuse", () => {
      const NEXT_ACCESS_TOKEN = "ya29.next-access-token"

      const grantNextAccessToken = () => {
        refreshAccessToken.mockResolvedValue({
          credentials: {
            access_token: NEXT_ACCESS_TOKEN,
            expiry_date: createFreshTokenExpiry(),
            scope: GRANTED_SCOPE,
          },
          res: null,
        })
      }

      describe("until shortly before the token expires", () => {
        const mintedAt = new Date("2026-11-18T10:00:00.000Z").getTime()
        const expiresAt = mintedAt + FRESH_TOKEN_LIFETIME_SECONDS * 1000
        const reuseMarginMs = 10 * 60 * 1000

        beforeEach(async () => {
          vi.useFakeTimers({ toFake: ["Date"] })
          vi.setSystemTime(mintedAt)
          refreshAccessToken.mockResolvedValue({
            credentials: {
              access_token: FRESH_ACCESS_TOKEN,
              expiry_date: expiresAt,
              scope: GRANTED_SCOPE,
            },
            res: null,
          })
          await connect({ code: CODE })
          await mintAccessToken()
        })

        afterEach(() => {
          vi.useRealTimers()
        })

        it("answers the token it minted again without asking Google", async () => {
          vi.setSystemTime(expiresAt - reuseMarginMs - 1000)
          grantNextAccessToken()

          const response = await mintAccessToken()

          expect(response.status).toBe(201)
          expect(response.body).toEqual({
            accessToken: FRESH_ACCESS_TOKEN,
            expiresIn: reuseMarginMs / 1000 + 1,
            scopes: GRANTED_SCOPE.split(" "),
          })
          expect(refreshAccessToken).toHaveBeenCalledTimes(1)
        })

        it("mints another once 10 minutes are left", async () => {
          vi.setSystemTime(expiresAt - reuseMarginMs)
          grantNextAccessToken()

          const response = await mintAccessToken()

          expect(response.body.accessToken).toBe(NEXT_ACCESS_TOKEN)
          expect(refreshAccessToken).toHaveBeenCalledTimes(2)
        })
      })

      it("forgets a minted token once its reuse window ends, without another call", async () => {
        const mintedAt = new Date("2026-11-18T10:00:00.000Z").getTime()
        const expiresAt = mintedAt + FRESH_TOKEN_LIFETIME_SECONDS * 1000
        const reuseMarginMs = 10 * 60 * 1000
        await connect({ code: CODE })
        vi.useFakeTimers({ toFake: ["Date", "setTimeout"] })
        vi.setSystemTime(mintedAt)
        refreshAccessToken.mockResolvedValue({
          credentials: {
            access_token: FRESH_ACCESS_TOKEN,
            expiry_date: expiresAt,
            scope: GRANTED_SCOPE,
          },
          res: null,
        })
        await googleConnectionService.mintAccessToken(READER_ID)

        await vi.advanceTimersByTimeAsync(expiresAt - reuseMarginMs - mintedAt)
        vi.setSystemTime(mintedAt)
        grantNextAccessToken()
        const { accessToken } =
          await googleConnectionService.mintAccessToken(READER_ID)
        vi.useRealTimers()

        expect(accessToken).toBe(NEXT_ACCESS_TOKEN)
      })

      it("shares one mint between the calls made while it runs", async () => {
        await connect({ code: CODE })
        const onMintedDuringRefresh = vi.fn()
        refreshAccessToken.mockImplementationOnce(
          async function mintAgainWhileRefreshing() {
            googleConnectionService
              .mintAccessToken(READER_ID)
              .then(onMintedDuringRefresh)

            return {
              credentials: {
                access_token: FRESH_ACCESS_TOKEN,
                expiry_date: createFreshTokenExpiry(),
                scope: GRANTED_SCOPE,
              },
              res: null,
            }
          },
        )

        const response = await mintAccessToken()

        await vi.waitFor(() =>
          expect(onMintedDuringRefresh).toHaveBeenCalledWith(
            expect.objectContaining({ accessToken: FRESH_ACCESS_TOKEN }),
          ),
        )
        expect(response.body.accessToken).toBe(FRESH_ACCESS_TOKEN)
        expect(refreshAccessToken).toHaveBeenCalledTimes(1)
      })

      it("keeps no token from a mint that failed", async () => {
        await connect({ code: CODE })
        refreshAccessToken.mockRejectedValueOnce(new Error("socket hang up"))

        const failed = await mintAccessToken()
        const retried = await mintAccessToken()

        expect(failed.status).toBe(500)
        expect(retried.status).toBe(201)
        expect(retried.body.accessToken).toBe(FRESH_ACCESS_TOKEN)
        expect(refreshAccessToken).toHaveBeenCalledTimes(2)
      })

      it("keeps each user's token to themselves", async () => {
        await connect({ code: CODE })
        await mintAccessToken()

        const response = await mintAccessToken(OTHER_READER_SESSION)

        expect(response.body.errors).toEqual([
          { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_FOUND },
        ])
      })

      it("forgets the token when the user disconnects", async () => {
        await connect({ code: CODE })
        await mintAccessToken()
        await disconnect()

        const response = await mintAccessToken()

        expect(response.body.errors).toEqual([
          { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_FOUND },
        ])
      })

      it("forgets the token when the user connects another account", async () => {
        const workRefreshToken = "1//work-refresh-token"
        await connect({ code: CODE })
        await mintAccessToken()
        grantTokens({
          refresh_token: workRefreshToken,
          id_token: ID_TOKEN,
          scope: GRANTED_SCOPE,
        })
        verifyIdToken.mockResolvedValue({
          getPayload: () => ({ sub: "work-sub", email: "reader@work.example" }),
        })
        await connect({ code: "4/work-code" })
        grantNextAccessToken()

        const response = await mintAccessToken()

        expect(response.body.accessToken).toBe(NEXT_ACCESS_TOKEN)
        expect(setCredentials).toHaveBeenLastCalledWith({
          refresh_token: workRefreshToken,
        })
      })

      it("mints another instead of a token Google refused, and keeps it", async () => {
        await connect({ code: CODE })
        await mintAccessToken()
        grantNextAccessToken()

        const replacement = await googleConnectionService.mintAccessToken(
          READER_ID,
          { refusedAccessToken: FRESH_ACCESS_TOKEN },
        )
        const kept = await mintAccessToken()

        expect(replacement.accessToken).toBe(NEXT_ACCESS_TOKEN)
        expect(kept.body.accessToken).toBe(NEXT_ACCESS_TOKEN)
        expect(refreshAccessToken).toHaveBeenCalledTimes(2)
      })

      it("mints once when Google answers the refused token again", async () => {
        await connect({ code: CODE })
        await mintAccessToken()

        const replacement = await googleConnectionService.mintAccessToken(
          READER_ID,
          { refusedAccessToken: FRESH_ACCESS_TOKEN },
        )

        expect(replacement.accessToken).toBe(FRESH_ACCESS_TOKEN)
        expect(refreshAccessToken).toHaveBeenCalledTimes(2)
      })

      it("mints one replacement for the calls that report the same refused token", async () => {
        await connect({ code: CODE })
        await mintAccessToken()
        grantNextAccessToken()

        const replacements = await Promise.all([
          googleConnectionService.mintAccessToken(READER_ID, {
            refusedAccessToken: FRESH_ACCESS_TOKEN,
          }),
          googleConnectionService.mintAccessToken(READER_ID, {
            refusedAccessToken: FRESH_ACCESS_TOKEN,
          }),
        ])

        expect(replacements.map(({ accessToken }) => accessToken)).toEqual([
          NEXT_ACCESS_TOKEN,
          NEXT_ACCESS_TOKEN,
        ])
        expect(refreshAccessToken).toHaveBeenCalledTimes(2)
      })
    })
  })

  describe("isConnected", () => {
    it("is false before the user connects", async () => {
      expect(await googleConnectionService.isConnected(READER_ID)).toBe(false)
    })

    it("is true once the user connects", async () => {
      await connect({ code: CODE })

      expect(await googleConnectionService.isConnected(READER_ID)).toBe(true)
    })

    it("is false once the stored credentials no longer decrypt", async () => {
      await connect({ code: CODE })
      const readerRow = rows.get(READER_GOOGLE_ROW_KEY)

      if (!readerRow) throw new Error("The connection was not saved")

      readerRow.encrypted_credentials = "1.no-longer-decrypts"

      expect(await googleConnectionService.isConnected(READER_ID)).toBe(false)
    })

    it("is false while the instance lacks the client secret", async () => {
      await connect({ code: CODE })
      instanceConfig.next({ ...CONFIG, googleClientSecret: undefined })

      expect(await googleConnectionService.isConnected(READER_ID)).toBe(false)
    })
  })
})
