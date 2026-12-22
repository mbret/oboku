import {
  buildSynologyLoginParams,
  type SynologySessionAuth,
} from "@oboku/synology"
import { once } from "node:events"
import {
  createServer,
  type IncomingMessage,
  type RequestListener,
  type Server,
  type ServerResponse,
} from "node:http"
import type { AddressInfo } from "node:net"
import { text } from "node:stream/consumers"
import { inspect } from "node:util"
import { ObokuErrorCode } from "@oboku/shared"
import { isNonPublicAddressError } from "../../../http/publicAddress.js"
import { setPrivateNetworkRequestsAllowed } from "../../../http/userAddressAgents.js"
import { throwSignInError } from "../../plugins/throwSourceError.js"
import { readSourceErrorCode } from "../../plugins/throwSourceError.fixture.js"
import { downloadSynologyStream, signInSynology } from "./dsmRequests.js"

const password = "dsm-password-1234"
const otpCode = "dsm-otp-code-5678"
const sid = "dsm-session-id-9012"

function abortResponseBody(
  _request: IncomingMessage,
  response: ServerResponse,
) {
  response.writeHead(200, { "content-length": "64" })
  response.write("{", function destroySocketMidBody() {
    response.socket?.destroy()
  })
}

function neverAnswer() {}

function redirectToInvalidUrl(
  _request: IncomingMessage,
  response: ServerResponse,
) {
  response.writeHead(302, { location: "http://invalid host/" })
  response.end()
}

function answerJson(status: number, payload: unknown): RequestListener {
  return function answerWithJson(_request, response) {
    response.writeHead(status, { "content-type": "application/json" })
    response.end(JSON.stringify(payload))
  }
}

const isPortAddress = (
  address: string | AddressInfo | null,
): address is AddressInfo => typeof address === "object" && address !== null

async function getError(operation: Promise<unknown>) {
  try {
    await operation
  } catch (error) {
    return error
  }
}

async function readDownloadedFile(baseUrl: string) {
  const { stream } = await downloadSynologyStream({
    urls: [
      `${baseUrl}/webapi/entry.cgi?_sid=${sid}`,
      `${baseUrl}/entry.cgi?_sid=${sid}`,
    ],
  })

  return text(stream)
}

const signIn = (
  auth: SynologySessionAuth,
  options?: { signal?: AbortSignal },
) =>
  signInSynology({
    auth,
    loginParams: buildSynologyLoginParams(auth, "SynologyDrive"),
    signal: options?.signal,
  })

const printInFull = (error: unknown) =>
  inspect(error, { depth: Number.POSITIVE_INFINITY })

describe("signInSynology", () => {
  it("keeps the password out of the error of a refused sign-in", async () => {
    const error = await getError(
      signIn({
        baseUrl: "https://127.0.0.1:5001",
        username: "alice",
        password,
      }),
    )

    expect(isNonPublicAddressError(error)).toBe(true)
    expect(printInFull(error)).not.toContain(password)
  })
})

describe("with a NAS on a private network", () => {
  let server: Server

  async function serve(handler: RequestListener) {
    server = createServer(handler).listen(0, "127.0.0.1")
    await once(server, "listening")

    const address = server.address()

    if (!isPortAddress(address)) throw new Error("Not listening on a port")

    return `http://127.0.0.1:${address.port}`
  }

  beforeEach(() => {
    setPrivateNetworkRequestsAllowed(true)
  })

  afterEach(async () => {
    setPrivateNetworkRequestsAllowed(false)
    server.close()
    await once(server, "close")
  })

  describe("signInSynology", () => {
    it.each([
      {
        failure: "the response body fails",
        handler: abortResponseBody,
        code: "ECONNRESET",
      },
      {
        failure: "a redirect leads to an invalid URL",
        handler: redirectToInvalidUrl,
        code: "ERR_FR_REDIRECTION_FAILURE",
      },
    ])(
      "keeps the password and OTP code out of the error when $failure",
      async ({ handler, code }) => {
        const baseUrl = await serve(handler)

        const error = await getError(
          signIn({
            baseUrl,
            username: "alice",
            password,
            otpCode,
          }),
        )
        const printedError = printInFull(error)

        expect(printedError).not.toContain(password)
        expect(printedError).not.toContain(otpCode)
        expect(error).toHaveProperty("cause.code", code)
      },
    )

    it.each([
      { answer: "404 at every API address", handler: answerJson(404, {}) },
      { answer: "an error status", handler: answerJson(500, {}) },
      {
        answer: "an API error",
        handler: answerJson(200, { success: false, error: { code: 101 } }),
      },
      { answer: "a payload it does not know", handler: answerJson(200, []) },
    ])(
      "fails as server unreachable when the NAS answers $answer",
      async ({ handler }) => {
        const baseUrl = await serve(handler)

        await expect(
          readSourceErrorCode(
            "synology-drive",
            signIn({ baseUrl, username: "alice", password }),
          ),
        ).resolves.toBe(
          ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
        )
      },
    )

    it("fails as timed out when the NAS does not answer before the deadline, which a sign-in reports as server unreachable", async () => {
      const baseUrl = await serve(neverAnswer)

      const signingIn = signIn(
        { baseUrl, username: "alice", password },
        { signal: AbortSignal.timeout(50) },
      )

      await expect(signingIn).rejects.toMatchObject({ kind: "timed-out" })
      await expect(
        signingIn.catch(throwSignInError("synology-drive")),
      ).rejects.toMatchObject({
        code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
      })
    })

    it.each([
      { answer: "401", handler: answerJson(401, {}) },
      {
        answer: "a wrong account or password",
        handler: answerJson(200, { success: false, error: { code: 400 } }),
      },
      {
        answer: "a missing 2-step verification code",
        handler: answerJson(200, { success: false, error: { code: 403 } }),
      },
      {
        answer: "an expired password",
        handler: answerJson(200, { success: false, error: { code: 409 } }),
      },
    ])(
      "fails as sign-in refused when the NAS answers $answer",
      async ({ handler }) => {
        const baseUrl = await serve(handler)

        await expect(
          readSourceErrorCode(
            "synology-drive",
            signIn({ baseUrl, username: "alice", password }),
          ),
        ).resolves.toBe(
          ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
        )
      },
    )
  })

  it.each([
    {
      request: "its answer to a sign-in",
      send: (baseUrl: string) =>
        signIn({ baseUrl, username: "alice", password }),
    },
    {
      request: "the error it sends instead of a file",
      send: readDownloadedFile,
    },
  ])(
    "fails as timed out, ending the answer, when the NAS does not finish $request",
    async ({ send }) => {
      vi.spyOn(AbortSignal, "timeout").mockImplementation(
        function createDeadlineThatPassesOnceTheReadStarted() {
          const deadline = new AbortController()

          setImmediate(function passDeadline() {
            deadline.abort(new DOMException("too late", "TimeoutError"))
          })

          return deadline.signal
        },
      )
      onTestFinished(function restoreDeadline() {
        vi.restoreAllMocks()
      })
      const baseUrl = await serve(function startJson(_request, response) {
        response.writeHead(200, { "content-type": "application/json" })
        response.write("{")
      })
      const requestReceived = once(server, "request")

      const failure = getError(send(baseUrl))
      const [, answer] = await requestReceived
      const answerEnded = once(answer, "close")

      await expect(failure).resolves.toMatchObject({ kind: "timed-out" })
      await answerEnded
    },
  )

  describe("downloadSynologyStream", () => {
    it.each([
      {
        failure: "the response body fails",
        handler: abortResponseBody,
        code: "ECONNRESET",
      },
      {
        failure: "a redirect leads to an invalid URL",
        handler: redirectToInvalidUrl,
        code: "ERR_FR_REDIRECTION_FAILURE",
      },
    ])(
      "keeps the session id out of the error when $failure",
      async ({ handler, code }) => {
        const baseUrl = await serve(handler)

        const error = await getError(readDownloadedFile(baseUrl))

        expect(printInFull(error)).not.toContain(sid)
        expect(error).toHaveProperty("cause.code", code)
      },
    )

    it.each([
      { answer: "404 at every address", handler: answerJson(404, {}) },
      { answer: "an error status", handler: answerJson(500, {}) },
      {
        answer: "a download error",
        handler: answerJson(200, { success: false, error: { code: 408 } }),
      },
    ])(
      "fails as server unreachable when the NAS answers $answer",
      async ({ handler }) => {
        const baseUrl = await serve(handler)

        await expect(
          readSourceErrorCode("synology-drive", readDownloadedFile(baseUrl)),
        ).resolves.toBe(
          ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
        )
      },
    )
  })
})
