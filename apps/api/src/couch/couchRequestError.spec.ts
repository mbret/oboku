import { createServer, type RequestListener, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { inspect } from "node:util"
import { JwtService } from "@nestjs/jwt"
import { Test } from "@nestjs/testing"
import { AppConfigService } from "../config/AppConfigService.js"
import { SecretsService } from "../config/SecretsService.js"
import { CouchService } from "./couch.service.js"
import {
  CouchRequestError,
  isCouchMissingDatabase,
  isCouchNotFound,
} from "./couchRequestError.js"

const ACCESS_SECRET = "access-secret-value"
const JWT = "signed-jwt"

const isPortAddress = (
  address: string | AddressInfo | null,
): address is AddressInfo => typeof address === "object" && address !== null

const startCouchDb = async (listener: RequestListener) => {
  const server = createServer(listener)

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))

  const address = server.address()

  if (!isPortAddress(address)) throw new Error("Not listening on a port")

  return { server, url: `http://127.0.0.1:${address.port}` }
}

const closeServer = (server: Server) =>
  new Promise((resolve) => server.close(resolve))

const answerJson = (status: number, body: unknown): RequestListener =>
  function answerWithJson(_request, response) {
    response.writeHead(status, { "content-type": "application/json" })
    response.end(JSON.stringify(body))
  }

const createCouchService = async (url: string) => {
  const module = await Test.createTestingModule({
    providers: [
      CouchService,
      {
        provide: AppConfigService,
        useValue: {
          COUCH_DB_URL: url,
          config: { get: () => ACCESS_SECRET },
        },
      },
      {
        provide: JwtService,
        useValue: { signAsync: vi.fn().mockResolvedValue(JWT) },
      },
      {
        provide: SecretsService,
        useValue: { getJwtPrivateKey: vi.fn().mockResolvedValue("key") },
      },
    ],
  }).compile()

  return module.get(CouchService)
}

const getFailure = (request: Promise<unknown>) =>
  request.then(
    function failOnAnswer() {
      throw new Error("The request did not fail")
    },
    function readFailure(failure: unknown) {
      return failure
    },
  )

describe("CouchDB request failures", () => {
  let server: Server | undefined

  afterEach(async () => {
    if (server?.listening) await closeServer(server)
    server = undefined
  })

  const serveCouchDb = async (listener: RequestListener) => {
    const started = await startCouchDb(listener)
    server = started.server

    return createCouchService(started.url)
  }

  it("names the request, CouchDB's answer and the code that made the request", async () => {
    const couchService = await serveCouchDb(
      answerJson(404, { error: "not_found", reason: "missing" }),
    )
    const db = await couchService.createNanoInstanceForUser({
      email: "reader@example.com",
    })

    async function readLibrarySyncOfReader() {
      return await db.get("library-sync-1")
    }

    const failure = await getFailure(readLibrarySyncOfReader())

    expect(failure).toBeInstanceOf(CouchRequestError)
    expect(failure).toMatchObject({
      message: `CouchDB answered 404 not_found (missing) to GET /userdb-${Buffer.from("reader@example.com").toString("hex")}/library-sync-1`,
      status: 404,
      reason: "missing",
    })
    expect(failure).toMatchObject({
      stack: expect.stringContaining("readLibrarySyncOfReader"),
    })
  })

  it("keeps none of the request's credentials", async () => {
    const couchService = await serveCouchDb(
      answerJson(409, {
        error: "conflict",
        reason: "Document update conflict.",
      }),
    )
    const db = await couchService.createNanoInstanceForUser({
      email: "reader@example.com",
    })

    const failure = await getFailure(db.insert({ _id: "book-1" }))

    expect(inspect(failure, { depth: null })).not.toContain(ACCESS_SECRET)
    expect(failure).toMatchObject({ status: 409, cause: undefined })
  })

  it("fails the requests of the server and of the databases it gives", async () => {
    const couchService = await serveCouchDb(
      answerJson(404, {
        error: "not_found",
        reason: "Database does not exist.",
      }),
    )
    const adminCouchDb = await couchService.createAdminNanoInstance()

    const databaseFailure = await getFailure(adminCouchDb.db.get("userdb-gone"))
    const findFailure = await getFailure(
      adminCouchDb.use("userdb-gone").find({ selector: {} }),
    )

    expect(databaseFailure).toMatchObject({
      message:
        "CouchDB answered 404 not_found (Database does not exist.) to GET /userdb-gone",
    })
    expect(findFailure).toMatchObject({
      message:
        "CouchDB answered 404 not_found (Database does not exist.) to POST /userdb-gone/_find",
    })
    expect(isCouchMissingDatabase(findFailure)).toBe(true)
    expect(isCouchNotFound(findFailure)).toBe(true)
  })

  it("fails a method called through call or bind, and a method of a method", async () => {
    const couchService = await serveCouchDb(
      answerJson(404, { error: "not_found", reason: "missing" }),
    )
    const adminCouchDb = await couchService.createAdminNanoInstance()
    const database = adminCouchDb.use("userdb-1")
    const compactView: unknown = Reflect.get(database.view, "compact")

    if (typeof compactView !== "function") {
      throw new Error("nano has no view.compact")
    }

    const failures = await Promise.all([
      getFailure(database.get.call(database, "book-1")),
      getFailure(database.get.bind(database)("book-1")),
      getFailure(Promise.resolve(compactView("books"))),
    ])

    const bookNotFound = expect.objectContaining({
      message:
        "CouchDB answered 404 not_found (missing) to GET /userdb-1/book-1",
      status: 404,
    })

    expect(failures).toEqual([
      bookNotFound,
      bookNotFound,
      expect.objectContaining({
        message:
          "CouchDB answered 404 not_found (missing) to POST /userdb-1/_compact/books",
        status: 404,
      }),
    ])
  })

  it("keeps the failure of a request that CouchDB did not answer as its cause", async () => {
    const couchService = await serveCouchDb(function dropConnection(request) {
      request.socket.destroy()
    })
    const db = await couchService.createNanoInstanceForUser({
      email: "reader@example.com",
    })

    const failure = await getFailure(db.get("book-1"))

    expect(failure).toMatchObject({
      message: "CouchDB request failed",
      status: undefined,
      cause: expect.objectContaining({
        message: expect.stringContaining("error happened in your connection"),
      }),
    })
  })

  it("answers a request that CouchDB accepts", async () => {
    const couchService = await serveCouchDb(
      answerJson(200, { _id: "book-1", _rev: "1-a" }),
    )
    const db = await couchService.createNanoInstanceForUser({
      email: "reader@example.com",
    })

    await expect(db.get("book-1")).resolves.toEqual({
      _id: "book-1",
      _rev: "1-a",
    })
  })
})
