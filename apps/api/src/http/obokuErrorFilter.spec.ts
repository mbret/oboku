import { Controller, Get, type INestApplication, Logger } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { ObokuErrorCode, ObokuSharedError } from "@oboku/shared"
import request from "supertest"
import type { App } from "supertest/types.js"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ObokuErrorFilter } from "./obokuErrorFilter.js"

function discardLogLine() {}

const sourceFailure = new Error("connect ECONNREFUSED")

const thrownErrors = {
  serverUnreachable: new ObokuSharedError(
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
    sourceFailure,
  ),
  signInRefused: new ObokuSharedError(
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
    sourceFailure,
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

  it("logs a failing server's answer with its code and its error", async () => {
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
    expect(loggedErrors).toHaveBeenCalledWith(
      `502 ${serverUnreachable.code}`,
      serverUnreachable,
    )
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
