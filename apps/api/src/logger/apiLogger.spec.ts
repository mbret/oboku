import { Controller, Get, type INestApplication, Logger } from "@nestjs/common"
import { Test } from "@nestjs/testing"
import request from "supertest"
import type { App } from "supertest/types.js"
import { ApiLogger } from "./apiLogger.js"

const REQUEST_URL =
  "https://nas.example/webapi/auth.cgi?passwd=dsm-password-1234"

const createFailureWithRequest = (message: string) =>
  Object.assign(new Error(message), { config: { url: REQUEST_URL } })

const routeFailure = createFailureWithRequest("The route failed")

@Controller("failures")
class FailingController {
  @Get()
  fail() {
    throw routeFailure
  }
}

function discardOutput() {
  return true
}

const captureOutput = () => {
  const stdout = vi
    .spyOn(process.stdout, "write")
    .mockImplementation(discardOutput)
  const stderr = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(discardOutput)

  return function readOutput() {
    return [...stdout.mock.calls, ...stderr.mock.calls]
      .map(([chunk]) => String(chunk))
      .join("")
  }
}

describe("ApiLogger", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each(["error", "warn"] as const)(
    "prints the stack of an error that %s logs, and the stack of each cause, but none of their other fields",
    (level) => {
      const readOutput = captureOutput()
      const cause = createFailureWithRequest("Invalid response: 401")
      const failure = new Error("The sync failed", { cause })

      new ApiLogger("Sync")[level]("Library sync 1 failed", failure)

      const output = readOutput()

      expect(output).not.toContain(REQUEST_URL)
      expect(output).toContain("Library sync 1 failed")
      expect(output).toContain(`${failure.stack}\nCaused by: ${cause.stack}`)
    },
  )

  it("prints a cause that is not an error as its string, and each error of a cause loop once", () => {
    const readOutput = captureOutput()
    const abortedFailure = new Error("The sync failed", { cause: "aborted" })
    const loopFailure = new Error("The sync failed again")
    const loopCause = new Error("Its cause failed", { cause: loopFailure })
    loopFailure.cause = loopCause

    const logger = new ApiLogger()
    logger.error("Library sync 1 failed", abortedFailure)
    logger.error("Library sync 2 failed", loopFailure)

    const output = readOutput()

    expect(output).toContain(`${abortedFailure.stack}\nCaused by: aborted`)
    expect(output).toContain(
      `${loopFailure.stack}\nCaused by: ${loopCause.stack}`,
    )
    expect(output).not.toContain(`${loopCause.stack}\nCaused by:`)
  })

  it("prints a thrown object that is not an error as its tag", () => {
    const readOutput = captureOutput()

    const logger = new ApiLogger()
    logger.error("Library sync 1 failed", { config: { url: REQUEST_URL } })
    logger.warn("Library sync 2 failed", Object.create(null))

    const output = readOutput()

    expect(output).not.toContain(REQUEST_URL)
    expect(output.match(/\[object Object\]/g)).toHaveLength(2)
  })

  it("prints a URL without its user name and password, in a message, an error and a stack", () => {
    const readOutput = captureOutput()
    const failure = new TypeError(
      "https://reader:dav-password@nas.example/dav is an url with embedded credentials.",
    )

    const logger = new ApiLogger()
    logger.warn("Connecting to https://reader:dav-password@nas.example/dav")
    logger.error("Sign-in failed", failure)
    logger.error(failure, failure.stack)

    const output = readOutput()

    expect(output).not.toContain("dav-password")
    expect(output).toContain("Connecting to https://nas.example/dav")
    expect(output).toContain("https://nas.example/dav is an url")
  })

  describe("as the logger of the app", () => {
    let app: INestApplication<App>

    beforeEach(async function startFailingApp() {
      const module = await Test.createTestingModule({
        controllers: [FailingController],
      }).compile()

      app = module.createNestApplication({ logger: new ApiLogger() })
      await app.init()
    })

    afterEach(async function closeFailingApp() {
      await app.close()
      Logger.overrideLogger(false)
    })

    it("prints the errors that Nest logs without their other fields", async () => {
      const readOutput = captureOutput()

      const response = await request(app.getHttpServer()).get("/failures")

      const output = readOutput()

      expect(response.status).toBe(500)
      expect(output).not.toContain(REQUEST_URL)
      expect(output).toContain(routeFailure.stack)
    })
  })
})
