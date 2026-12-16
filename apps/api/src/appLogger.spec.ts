import { Controller, Get, type INestApplication } from "@nestjs/common"
import { JwtService } from "@nestjs/jwt"
import { Test } from "@nestjs/testing"
import request from "supertest"
import type { App } from "supertest/types.js"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createAppLogger } from "./appLogger.js"
import { AppConfigService } from "./config/AppConfigService.js"
import { SecretsService } from "./config/SecretsService.js"
import { CouchService } from "./couch/couch.service.js"

const COUCH_ACCESS_SECRET = "couch-access-secret-1234"

function answerMissingDocument() {
  return Promise.resolve(
    Response.json({ error: "not_found", reason: "missing" }, { status: 404 }),
  )
}

@Controller("books")
class BooksController {
  constructor(private readonly couchService: CouchService) {}

  @Get()
  readMissingBook() {
    return this.couchService
      .createNanoInstance({})
      .use("userdb-reader")
      .get("missing-book")
  }
}

describe("createAppLogger", () => {
  let app: INestApplication<App>

  beforeEach(async function startAppReadingCouchDb() {
    vi.stubGlobal("fetch", vi.fn(answerMissingDocument))

    const module = await Test.createTestingModule({
      controllers: [BooksController],
      providers: [
        CouchService,
        {
          provide: AppConfigService,
          useValue: {
            COUCH_DB_URL: "http://couchdb.example:5984",
            config: {
              get: (key: string) =>
                key === "TMP_X_ACCESS_SECRET" ? COUCH_ACCESS_SECRET : undefined,
            },
          },
        },
        { provide: JwtService, useValue: {} },
        { provide: SecretsService, useValue: {} },
      ],
    }).compile()

    const logger = createAppLogger()
    logger.setLogLevels(["error"])
    app = module.createNestApplication({ logger })
    await app.init()
  })

  afterEach(async function closeApp() {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    await app.close()
  })

  it("logs a failed CouchDB request without its access secret", async () => {
    const writtenErrors = vi
      .spyOn(process.stderr, "write")
      .mockReturnValue(true)

    const response = await request(app.getHttpServer()).get("/books")

    const loggedText = writtenErrors.mock.calls
      .map(([chunk]) => String(chunk))
      .join("\n")

    expect(response.status).toBe(500)
    expect(loggedText).toContain("[ExceptionsHandler]")
    expect(loggedText).toContain("x-access-secret")
    expect(loggedText).not.toContain(COUCH_ACCESS_SECRET)
  })
})
