import { inspect } from "node:util"
import { Controller, Get, type INestApplication, Logger } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { ObokuErrorCode, ObokuSharedError } from "@oboku/shared"
import request from "supertest"
import type { App } from "supertest/types.js"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ObokuErrorFilter } from "./obokuErrorFilter.js"

function discardLogLine() {}

const REQUEST_URL =
  "https://nas.example/webapi/auth.cgi?passwd=dsm-password-1234"

const WEBDAV_PASSWORD = "nas@secret"

const sourceFailure = Object.assign(new Error("connect ECONNREFUSED"), {
  config: { url: REQUEST_URL },
})

const thrownErrors = {
  serverUnreachable: new ObokuSharedError(
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
    sourceFailure,
  ),
  signInRefused: new ObokuSharedError(
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
    sourceFailure,
  ),
  addressWithPassword: new ObokuSharedError(
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
    new TypeError(
      `https://reader:${WEBDAV_PASSWORD}@nas.example/dav is an url with embedded credentials.`,
    ),
  ),
}

@Controller("failures")
class FailingController {
  @Get("server-unreachable")
  failWithUnreachableServer() {
    throw thrownErrors.serverUnreachable
  }

  @Get("sign-in-refused")
  failWithRefusedSignIn() {
    throw thrownErrors.signInRefused
  }

  @Get("address-with-password")
  failWithAddressWithPassword() {
    throw thrownErrors.addressWithPassword
  }
}

describe("ObokuErrorFilter", () => {
  let app: INestApplication<App>

  beforeEach(async function startFailingApp() {
    const module = await Test.createTestingModule({
      controllers: [FailingController],
      providers: [{ provide: APP_FILTER, useClass: ObokuErrorFilter }],
    }).compile()

    app = module.createNestApplication({ logger: false })
    await app.init()
  })

  afterEach(async function closeFailingApp() {
    vi.restoreAllMocks()
    await app.close()
  })

  it("logs the stack of a failing server's answer and of each cause, none of their other fields", async () => {
    const loggedErrors = vi
      .spyOn(Logger.prototype, "error")
      .mockImplementation(discardLogLine)
    const { serverUnreachable } = thrownErrors

    const response = await request(app.getHttpServer()).get(
      "/failures/server-unreachable",
    )

    expect(response.status).toBe(502)
    expect(response.body).toEqual({
      errors: [{ code: serverUnreachable.code }],
    })
    expect(
      inspect(loggedErrors.mock.calls, { depth: Number.POSITIVE_INFINITY }),
    ).not.toContain(REQUEST_URL)
    expect(loggedErrors).toHaveBeenCalledWith(
      `502 ${serverUnreachable.code}`,
      `${serverUnreachable.stack}\nCaused by: ${sourceFailure.stack}`,
    )
  })

  it("logs a URL in a message without its user name and password", async () => {
    const loggedErrors = vi
      .spyOn(Logger.prototype, "error")
      .mockImplementation(discardLogLine)

    await request(app.getHttpServer()).get("/failures/address-with-password")

    const loggedText = inspect(loggedErrors.mock.calls, {
      depth: Number.POSITIVE_INFINITY,
    })

    expect(loggedText).not.toContain(WEBDAV_PASSWORD)
    expect(loggedText).toContain("https://nas.example/dav is an url")
  })

  it("logs nothing for a refusal", async () => {
    const loggedErrors = vi
      .spyOn(Logger.prototype, "error")
      .mockImplementation(discardLogLine)

    const response = await request(app.getHttpServer()).get(
      "/failures/sign-in-refused",
    )

    expect(response.status).toBe(400)
    expect(loggedErrors).not.toHaveBeenCalled()
  })
})
