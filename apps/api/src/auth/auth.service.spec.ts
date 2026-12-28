import type { Mock } from "vitest"
import { BadRequestException } from "@nestjs/common"
import { JwtService, TokenExpiredError } from "@nestjs/jwt"
import { Test, TestingModule } from "@nestjs/testing"
import { ObokuErrorCode, ObokuSharedError } from "@oboku/shared"
import bcrypt from "bcrypt"
import type createNano from "nano"
import { BehaviorSubject } from "rxjs"
import type { InstanceConfig } from "../admin/instance-config/instance-config.service.js"
import { InstanceConfigService } from "../admin/instance-config/instance-config.service.js"
import { AppConfigService } from "../config/AppConfigService.js"
import { SecretsService } from "../config/SecretsService.js"
import { CouchService, emailToUserDbName } from "../couch/couch.service.js"
import { EmailService } from "../email/EmailService.js"
import { RefreshTokensService } from "../features/postgres/refreshTokens.service.js"
import { UserPostgresService } from "../features/postgres/user-postgres.service.js"
import { AuthService } from "./auth.service.js"
import { RefreshProofService } from "./refresh-proof.service.js"

const { verifyIdToken } = vi.hoisted(function createVerifyIdTokenSpy() {
  return { verifyIdToken: vi.fn() }
})

vi.mock("google-auth-library", async (importOriginal) => ({
  ...(await importOriginal()),
  OAuth2Client: function FakeOAuth2Client() {
    return { verifyIdToken }
  },
}))

vi.mock("../couch/userDbIndexes.js", function mockUserDbIndexes() {
  return {
    ensureUserDbIndexes: vi
      .fn()
      .mockResolvedValue({ created: [], existing: [] }),
  }
})

const readerPasswordHash = bcrypt.hashSync("secret", 4)

const readerSignIn = {
  email: "reader@example.com",
  password: "secret",
  installation_id: "installation-1",
  public_key: { kty: "EC", crv: "P-256", x: "x", y: "y" },
}

const createFakeAdminNano = ({
  userDbExists,
  couchUserName = "reader@example.com",
}: {
  userDbExists: boolean
  couchUserName?: string
}) => {
  const couchUser = {
    _id: `org.couchdb.user:${couchUserName}`,
    _rev: "1-abc",
    name: couchUserName,
    email: couchUserName,
    type: "user",
    roles: [],
  }
  let dbExists = userDbExists

  const usersDb = {
    get: vi.fn(async function getUserDocIfExists(id: string) {
      if (id !== couchUser._id) {
        throw Object.assign(new Error("not_found"), { statusCode: 404 })
      }
      return couchUser
    }),
    find: vi.fn().mockResolvedValue({ docs: [couchUser] }),
    insert: vi.fn(async function recreateDatabaseLikeCouchPeruser() {
      dbExists = true
      return { ok: true, id: couchUser._id, rev: "2-def" }
    }),
  }
  const server = {
    use: vi.fn(function useUsersDb() {
      return usersDb
    }),
    db: {
      get: vi.fn(async function getDatabaseIfExists() {
        if (dbExists) return { db_name: "userdb" }
        throw Object.assign(new Error("not_found"), { statusCode: 404 })
      }),
    },
  }

  return {
    // Only `_users` get/find/insert and `db.get` are exercised; nano's full
    // ServerScope surface is irrelevant to these tests.
    server: server as unknown as createNano.ServerScope,
    usersDb,
    couchUser,
  }
}

describe("AuthService", () => {
  let service: AuthService
  let userPostgresService: {
    findByEmail: Mock
    findById: Mock
    create: Mock
    save: Mock
  }
  let couchService: {
    generateUserJWT: Mock
    createAdminNanoInstance: Mock
  }
  let jwtService: {
    signAsync: Mock
    verifyAsync: Mock
    decode: Mock
  }
  let refreshTokensService: {
    issueTokenForInstallation: Mock
    findByToken: Mock
    rotateForRefresh: Mock
    deleteById: Mock
    revokeBySessionId: Mock
  }
  let refreshProofService: {
    isProofValid: Mock
  }
  let emailService: {
    getSignUpLink: Mock
    sendSignUpLink: Mock
    sendMagicLink: Mock
  }
  let instanceConfig: BehaviorSubject<Pick<InstanceConfig, "googleClientId">>

  beforeEach(async () => {
    verifyIdToken.mockReset()
    instanceConfig = new BehaviorSubject({})
    userPostgresService = {
      findByEmail: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      save: vi.fn(),
    }
    couchService = {
      generateUserJWT: vi.fn(),
      createAdminNanoInstance: vi.fn(),
    }
    jwtService = {
      signAsync: vi.fn().mockResolvedValue("signup-token"),
      verifyAsync: vi.fn(),
      decode: vi.fn(),
    }
    refreshTokensService = {
      issueTokenForInstallation: vi.fn(),
      findByToken: vi.fn(),
      rotateForRefresh: vi.fn(),
      deleteById: vi.fn().mockResolvedValue(undefined),
      revokeBySessionId: vi.fn().mockResolvedValue(undefined),
    }
    refreshProofService = {
      isProofValid: vi.fn(),
    }
    emailService = {
      getSignUpLink: vi
        .fn()
        .mockReturnValue(
          "https://app.example.com/signup/complete?token=signup-token",
        ),
      sendSignUpLink: vi.fn(),
      sendMagicLink: vi.fn(),
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: UserPostgresService,
          useValue: userPostgresService,
        },
        {
          provide: AppConfigService,
          useValue: {},
        },
        {
          provide: CouchService,
          useValue: couchService,
        },
        {
          provide: JwtService,
          useValue: jwtService,
        },
        {
          provide: RefreshTokensService,
          useValue: refreshTokensService,
        },
        {
          provide: SecretsService,
          useValue: {
            getJwtPrivateKey: vi.fn().mockResolvedValue("private-key"),
            getJwtPublicKey: vi.fn().mockResolvedValue("public-key"),
          },
        },
        {
          provide: EmailService,
          useValue: emailService,
        },
        {
          provide: RefreshProofService,
          useValue: refreshProofService,
        },
        {
          provide: InstanceConfigService,
          useValue: { getConfig: () => instanceConfig },
        },
      ],
    }).compile()

    service = module.get<AuthService>(AuthService)
  })

  it("rejects admin-generated sign up links for accounts that already have a password", async () => {
    userPostgresService.findByEmail.mockResolvedValue({
      email: "reader@example.com",
      password: "hashed-password",
    })

    await expect(
      service.generateSignUpLink({ email: "reader@example.com" }),
    ).rejects.toEqual(
      new ObokuSharedError(ObokuErrorCode.ERROR_ACCOUNT_ALREADY_EXISTS),
    )

    expect(jwtService.signAsync).not.toHaveBeenCalled()
    expect(emailService.getSignUpLink).not.toHaveBeenCalled()
  })

  it("generates admin sign up links for accounts without a local password", async () => {
    userPostgresService.findByEmail.mockResolvedValue({
      email: "reader@example.com",
      password: null,
    })

    await expect(
      service.generateSignUpLink({
        email: "reader@example.com",
        appPublicUrl: "https://app.example.com",
      }),
    ).resolves.toBe(
      "https://app.example.com/signup/complete?token=signup-token",
    )

    expect(jwtService.signAsync).toHaveBeenCalled()
    expect(emailService.getSignUpLink).toHaveBeenCalledWith({
      appPublicUrl: "https://app.example.com",
      token: "signup-token",
    })
  })

  it.each([
    {
      flow: "sign-up",
      send: "sendSignUpLink",
      user: null,
      request: (authService: AuthService) =>
        authService.requestSignUp({ email: "reader@example.com" }),
    },
    {
      flow: "magic link",
      send: "sendMagicLink",
      user: {
        email: "reader@example.com",
        password: "hashed-password",
        emailVerified: false,
      },
      request: (authService: AuthService) =>
        authService.requestMagicLink({ email: "reader@example.com" }),
    },
  ] as const)(
    "answers with the code of an unsent email, and its cause, when the $flow email cannot be sent",
    async ({ send, user, request }) => {
      userPostgresService.findByEmail.mockResolvedValue(user)
      const smtpError = new Error("SMTP refused the email")

      emailService[send].mockRejectedValue(smtpError)

      await expect(request(service)).rejects.toMatchObject({
        code: ObokuErrorCode.ERROR_AUTH_EMAIL_NOT_SENT,
        cause: smtpError,
      })
    },
  )

  describe.each<{
    method: "verifySignUpToken" | "verifyMagicLinkToken"
    type: "signup" | "magic-link"
    otherType: "signup" | "magic-link"
    invalidErrorCode: ObokuErrorCode
  }>([
    {
      method: "verifySignUpToken",
      type: "signup",
      otherType: "magic-link",
      invalidErrorCode: ObokuErrorCode.ERROR_SIGNUP_LINK_INVALID,
    },
    {
      method: "verifyMagicLinkToken",
      type: "magic-link",
      otherType: "signup",
      invalidErrorCode: ObokuErrorCode.ERROR_MAGIC_LINK_INVALID,
    },
  ])("$method", ({ method, type, otherType, invalidErrorCode }) => {
    it("returns the email of a valid token", async () => {
      jwtService.verifyAsync.mockResolvedValue({
        sub: "reader@example.com",
        type,
      })

      await expect(service[method]("email-link-token")).resolves.toBe(
        "reader@example.com",
      )

      expect(jwtService.verifyAsync).toHaveBeenCalledWith("email-link-token", {
        publicKey: "public-key",
        algorithms: ["RS256"],
      })
    })

    it("rejects a token of the other type", async () => {
      jwtService.verifyAsync.mockResolvedValue({
        sub: "reader@example.com",
        type: otherType,
      })

      await expect(service[method]("email-link-token")).rejects.toEqual(
        new ObokuSharedError(invalidErrorCode),
      )
    })

    it("rejects an expired token", async () => {
      jwtService.verifyAsync.mockRejectedValue(
        new TokenExpiredError("jwt expired", new Date()),
      )

      await expect(service[method]("email-link-token")).rejects.toEqual(
        new ObokuSharedError(invalidErrorCode),
      )
    })
  })

  it("revokes the session by id on logout", async () => {
    await service.logout({ sessionId: "session-1" })

    expect(refreshTokensService.revokeBySessionId).toHaveBeenCalledWith(
      "session-1",
    )
  })

  it("refuses Google sign-in while no Google client id is configured", async () => {
    await expect(
      service.signInWithGoogle({
        token: "google-id-token",
        installation_id: readerSignIn.installation_id,
        public_key: readerSignIn.public_key,
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(verifyIdToken).not.toHaveBeenCalled()
  })

  it("checks a Google ID token against the configured Google client id", async () => {
    instanceConfig.next({ googleClientId: "client-id" })
    verifyIdToken.mockResolvedValue({ getPayload: () => undefined })

    await expect(
      service.signInWithGoogle({
        token: "google-id-token",
        installation_id: readerSignIn.installation_id,
        public_key: readerSignIn.public_key,
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(verifyIdToken).toHaveBeenCalledWith({
      idToken: "google-id-token",
      audience: "client-id",
    })
  })

  it("issues per-installation refresh sessions when generating tokens", async () => {
    couchService.generateUserJWT.mockResolvedValue("access-token")
    refreshTokensService.issueTokenForInstallation.mockResolvedValue({
      refreshToken: "refresh-token",
      sessionId: "session-1",
    })

    await expect(
      service.generateTokens({
        email: "reader@example.com",
        userId: 1,
        installationId: "installation-1",
        publicKey: '{"kty":"EC"}',
      }),
    ).resolves.toEqual({
      accessToken: "access-token",
      refreshToken: "refresh-token",
      sessionId: "session-1",
    })

    expect(couchService.generateUserJWT).toHaveBeenCalledWith({
      email: "reader@example.com",
      userId: 1,
    })
    expect(refreshTokensService.issueTokenForInstallation).toHaveBeenCalledWith(
      {
        userId: 1,
        installationId: "installation-1",
        publicKey: '{"kty":"EC"}',
      },
    )
  })

  it("rotates the refresh token and returns the newly issued one", async () => {
    const presentedRow = {
      id: 7,
      user_id: 42,
      installation_id: "installation-1",
      public_key: '{"kty":"EC"}',
      session_id: "session-1",
    }
    refreshTokensService.findByToken.mockResolvedValue(presentedRow)
    refreshProofService.isProofValid.mockResolvedValue(true)
    refreshTokensService.rotateForRefresh.mockResolvedValue({
      status: "rotated",
      session: { id: 7, user_id: 42, installation_id: "installation-1" },
      refreshToken: "rotated-refresh-token",
    })
    userPostgresService.findById.mockResolvedValue({
      id: 42,
      email: "reader@example.com",
      couchName: "reader@example.com",
    })
    couchService.generateUserJWT.mockResolvedValue("fresh-access-token")

    await expect(
      service.refreshToken({
        refreshToken: "opaque-refresh-token",
        proof: "valid-proof",
      }),
    ).resolves.toEqual({
      accessToken: "fresh-access-token",
      refreshToken: "rotated-refresh-token",
    })

    expect(refreshTokensService.rotateForRefresh).toHaveBeenCalledWith(
      presentedRow,
    )
    expect(userPostgresService.findById).toHaveBeenCalledWith(42)
    expect(couchService.generateUserJWT).toHaveBeenCalledWith({
      email: "reader@example.com",
      userId: 42,
    })
    expect(couchService.createAdminNanoInstance).not.toHaveBeenCalled()
    expect(refreshTokensService.deleteById).not.toHaveBeenCalled()
  })

  it("issues the refreshed access token with the recorded legacy Couch name", async () => {
    refreshTokensService.findByToken.mockResolvedValue({
      id: 7,
      user_id: 42,
      installation_id: "installation-1",
      public_key: '{"kty":"EC"}',
      session_id: "session-1",
    })
    refreshProofService.isProofValid.mockResolvedValue(true)
    refreshTokensService.rotateForRefresh.mockResolvedValue({
      status: "rotated",
      session: { id: 7, user_id: 42, installation_id: "installation-1" },
      refreshToken: "rotated-refresh-token",
    })
    userPostgresService.findById.mockResolvedValue({
      id: 42,
      email: "reader@example.com",
      couchName: "Reader@Example.com",
    })
    couchService.generateUserJWT.mockResolvedValue("fresh-access-token")

    await service.refreshToken({
      refreshToken: "opaque-refresh-token",
      proof: "valid-proof",
    })

    expect(couchService.generateUserJWT).toHaveBeenCalledWith({
      email: "Reader@Example.com",
      userId: 42,
    })
  })

  it("rejects refresh for an account that has not signed in since couchName was recorded", async () => {
    refreshTokensService.findByToken.mockResolvedValue({
      id: 7,
      user_id: 42,
      installation_id: "installation-1",
      public_key: '{"kty":"EC"}',
      session_id: "session-1",
    })
    refreshProofService.isProofValid.mockResolvedValue(true)
    refreshTokensService.rotateForRefresh.mockResolvedValue({
      status: "rotated",
      session: { id: 7, user_id: 42, installation_id: "installation-1" },
      refreshToken: "rotated-refresh-token",
    })
    userPostgresService.findById.mockResolvedValue({
      id: 42,
      email: "reader@example.com",
    })

    await expect(
      service.refreshToken({
        refreshToken: "opaque-refresh-token",
        proof: "valid-proof",
      }),
    ).rejects.toThrow()

    expect(couchService.generateUserJWT).not.toHaveBeenCalled()
    expect(refreshTokensService.deleteById).not.toHaveBeenCalled()
  })

  it("rejects refresh with an unknown token before attempting rotation", async () => {
    refreshTokensService.findByToken.mockResolvedValue(null)

    await expect(
      service.refreshToken({ refreshToken: "stale-refresh-token" }),
    ).rejects.toThrow()

    expect(refreshTokensService.rotateForRefresh).not.toHaveBeenCalled()
    expect(userPostgresService.findById).not.toHaveBeenCalled()
  })

  it("rejects refresh with an invalid (aged-out) token", async () => {
    refreshTokensService.findByToken.mockResolvedValue({
      id: 7,
      user_id: 42,
      installation_id: "installation-1",
      public_key: '{"kty":"EC"}',
      session_id: "session-1",
    })
    refreshProofService.isProofValid.mockResolvedValue(true)
    refreshTokensService.rotateForRefresh.mockResolvedValue({
      status: "invalid",
    })

    await expect(
      service.refreshToken({
        refreshToken: "stale-refresh-token",
        proof: "valid-proof",
      }),
    ).rejects.toThrow()

    expect(userPostgresService.findById).not.toHaveBeenCalled()
    expect(refreshTokensService.deleteById).not.toHaveBeenCalled()
  })

  it("removes dangling refresh sessions when the user no longer exists", async () => {
    refreshTokensService.findByToken.mockResolvedValue({
      id: 7,
      user_id: 42,
      installation_id: "installation-1",
      public_key: '{"kty":"EC"}',
      session_id: "session-1",
    })
    refreshProofService.isProofValid.mockResolvedValue(true)
    refreshTokensService.rotateForRefresh.mockResolvedValue({
      status: "rotated",
      session: { id: 7, user_id: 42, installation_id: "installation-1" },
      refreshToken: "rotated-refresh-token",
    })
    userPostgresService.findById.mockResolvedValue(null)

    await expect(
      service.refreshToken({
        refreshToken: "opaque-refresh-token",
        proof: "valid-proof",
      }),
    ).rejects.toThrow()

    expect(refreshTokensService.deleteById).toHaveBeenCalledWith(7)
  })

  it("rejects refresh of a key-bound session without a proof", async () => {
    refreshTokensService.findByToken.mockResolvedValue({
      id: 7,
      user_id: 42,
      installation_id: "installation-1",
      public_key: '{"kty":"EC"}',
    })

    await expect(
      service.refreshToken({ refreshToken: "opaque-refresh-token" }),
    ).rejects.toThrow()

    expect(refreshProofService.isProofValid).not.toHaveBeenCalled()
    expect(refreshTokensService.rotateForRefresh).not.toHaveBeenCalled()
  })

  it("rejects refresh of a key-bound session when the proof does not verify", async () => {
    refreshTokensService.findByToken.mockResolvedValue({
      id: 7,
      user_id: 42,
      installation_id: "installation-1",
      public_key: '{"kty":"EC"}',
    })
    refreshProofService.isProofValid.mockResolvedValue(false)

    await expect(
      service.refreshToken({
        refreshToken: "opaque-refresh-token",
        proof: "tampered-proof",
      }),
    ).rejects.toThrow()

    expect(refreshProofService.isProofValid).toHaveBeenCalledWith({
      proof: "tampered-proof",
      boundPublicKey: '{"kty":"EC"}',
    })
    expect(refreshTokensService.rotateForRefresh).not.toHaveBeenCalled()
  })

  it("rejects refresh of an unbound (pre-binding) session even with a proof", async () => {
    refreshTokensService.findByToken.mockResolvedValue({
      id: 7,
      user_id: 42,
      installation_id: "installation-1",
      public_key: null,
    })

    await expect(
      service.refreshToken({
        refreshToken: "opaque-refresh-token",
        proof: "valid-proof",
      }),
    ).rejects.toThrow()

    expect(refreshProofService.isProofValid).not.toHaveBeenCalled()
    expect(refreshTokensService.rotateForRefresh).not.toHaveBeenCalled()
  })

  it("rejects refresh of a session with no session id (pre session-scoped logout)", async () => {
    refreshTokensService.findByToken.mockResolvedValue({
      id: 7,
      user_id: 42,
      installation_id: "installation-1",
      public_key: '{"kty":"EC"}',
      session_id: null,
    })
    refreshProofService.isProofValid.mockResolvedValue(true)

    await expect(
      service.refreshToken({
        refreshToken: "legacy-refresh-token",
        proof: "valid-proof",
      }),
    ).rejects.toThrow()

    expect(refreshTokensService.rotateForRefresh).not.toHaveBeenCalled()
  })

  it("registers the sign-in public key with the issued refresh session", async () => {
    couchService.generateUserJWT.mockResolvedValue("access-token")
    refreshTokensService.issueTokenForInstallation.mockResolvedValue({
      refreshToken: "refresh-token",
      sessionId: "session-1",
    })

    await service.generateTokens({
      email: "reader@example.com",
      userId: 1,
      installationId: "installation-1",
      publicKey: '{"kty":"EC","crv":"P-256"}',
    })

    expect(refreshTokensService.issueTokenForInstallation).toHaveBeenCalledWith(
      {
        userId: 1,
        installationId: "installation-1",
        publicKey: '{"kty":"EC","crv":"P-256"}',
      },
    )
  })

  const mockReaderSignInDependencies = ({
    couchName,
  }: {
    couchName?: string
  } = {}) => {
    userPostgresService.findByEmail.mockResolvedValue({
      id: 1,
      email: "reader@example.com",
      password: readerPasswordHash,
      emailVerified: true,
      couchName,
    })
    couchService.generateUserJWT.mockResolvedValue("access-token")
    refreshTokensService.issueTokenForInstallation.mockResolvedValue({
      refreshToken: "refresh-token",
      sessionId: "session-1",
    })
  }

  it("signs in an existing user without rewriting their _users doc when their database exists", async () => {
    mockReaderSignInDependencies()
    const { server, usersDb } = createFakeAdminNano({ userDbExists: true })
    couchService.createAdminNanoInstance.mockResolvedValue(server)

    const session = await service.signInWithEmail(readerSignIn)

    expect(usersDb.insert).not.toHaveBeenCalled()
    expect(session.dbName).toBe(emailToUserDbName("reader@example.com"))
  })

  it("recreates a missing user database through couch_peruser before signing in", async () => {
    mockReaderSignInDependencies()
    const { server, usersDb, couchUser } = createFakeAdminNano({
      userDbExists: false,
    })
    couchService.createAdminNanoInstance.mockResolvedValue(server)

    const session = await service.signInWithEmail(readerSignIn)

    expect(usersDb.insert).toHaveBeenCalledWith(couchUser, couchUser._id)
    expect(session.dbName).toBe(emailToUserDbName("reader@example.com"))
  })

  it("records the Couch name on the account at sign-in", async () => {
    mockReaderSignInDependencies()
    const { server } = createFakeAdminNano({ userDbExists: true })
    couchService.createAdminNanoInstance.mockResolvedValue(server)

    await service.signInWithEmail(readerSignIn)

    expect(userPostgresService.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, couchName: "reader@example.com" }),
    )
  })

  it("keeps a legacy account on its original Couch name and database", async () => {
    mockReaderSignInDependencies()
    const { server, usersDb } = createFakeAdminNano({
      userDbExists: true,
      couchUserName: "Reader@Example.com",
    })
    couchService.createAdminNanoInstance.mockResolvedValue(server)

    const session = await service.signInWithEmail(readerSignIn)

    expect(usersDb.insert).not.toHaveBeenCalled()
    expect(session.dbName).toBe(emailToUserDbName("Reader@Example.com"))
    expect(couchService.generateUserJWT).toHaveBeenCalledWith(
      expect.objectContaining({ email: "Reader@Example.com" }),
    )
    expect(userPostgresService.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, couchName: "Reader@Example.com" }),
    )
  })

  it("does not rewrite the account when its Couch name is already recorded", async () => {
    mockReaderSignInDependencies({ couchName: "reader@example.com" })
    const { server } = createFakeAdminNano({ userDbExists: true })
    couchService.createAdminNanoInstance.mockResolvedValue(server)

    await service.signInWithEmail(readerSignIn)

    expect(userPostgresService.save).not.toHaveBeenCalled()
  })
})
