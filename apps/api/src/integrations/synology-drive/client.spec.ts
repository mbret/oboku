import type { SynologyDriveSession } from "@oboku/synology"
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
import { isNonPublicAddressError } from "../../http/publicAddress.js"
import { setPrivateNetworkRequestsAllowed } from "../../http/userAddressAgents.js"
import { readSourceErrorCode } from "../plugins/throwSourceError.fixture.js"
import {
  downloadSynologyDriveStream,
  getSynchronizeAbleLibrarySyncFromItems,
  signInSynologyDrive,
} from "./client.js"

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

async function readDownloadedFile(session: SynologyDriveSession) {
  const { stream } = await downloadSynologyDriveStream({
    fileId: "42",
    session,
  })

  return text(stream)
}

const printInFull = (error: unknown) =>
  inspect(error, { depth: Number.POSITIVE_INFINITY })

describe("signInSynologyDrive", () => {
  it("keeps the password out of the error of a refused sign-in", async () => {
    const error = await getError(
      signInSynologyDrive({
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

  describe("signInSynologyDrive", () => {
    it.each([
      {
        failure: "the response body fails",
        handler: abortResponseBody,
        code: "ERR_BAD_RESPONSE",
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
          signInSynologyDrive({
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
            signInSynologyDrive({ baseUrl, username: "alice", password }),
          ),
        ).resolves.toBe(
          ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
        )
      },
    )

    it("fails as server unreachable when the NAS does not answer before the signal aborts", async () => {
      const baseUrl = await serve(neverAnswer)

      await expect(
        readSourceErrorCode(
          "synology-drive",
          signInSynologyDrive(
            { baseUrl, username: "alice", password },
            { signal: AbortSignal.timeout(50) },
          ),
        ),
      ).resolves.toBe(
        ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
      )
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
            signInSynologyDrive({ baseUrl, username: "alice", password }),
          ),
        ).resolves.toBe(
          ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
        )
      },
    )
  })

  describe("downloadSynologyDriveStream", () => {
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

        const error = await getError(
          readDownloadedFile({
            auth: { baseUrl },
            sid,
          }),
        )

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
          readSourceErrorCode(
            "synology-drive",
            readDownloadedFile({
              auth: { baseUrl },
              sid,
            }),
          ),
        ).resolves.toBe(
          ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
        )
      },
    )
  })

  describe("getSynchronizeAbleLibrarySyncFromItems", () => {
    const books = {
      file_id: 101,
      name: "Books",
      type: "dir",
      display_path: "/mydrive/Books",
    }
    const dune = {
      file_id: "882614127090888705",
      permanent_id: "pBxUW1Fr",
      name: "Dune.epub",
      type: "file",
      display_path: "/mydrive/Books/Dune.epub",
    }

    function answerAsDrive(request: IncomingMessage, response: ServerResponse) {
      const { searchParams } = new URL(request.url ?? "/", "http://nas")
      const path = searchParams.get("path")
      const data =
        searchParams.get("method") === "list"
          ? { items: path === "id:101" ? [dune] : [] }
          : path === "id:101"
            ? books
            : dune

      answerJson(200, { success: true, data })(request, response)
    }

    const synchronize = async (items: string[]) => {
      const baseUrl = await serve(answerAsDrive)

      return getSynchronizeAbleLibrarySyncFromItems({
        connectorId: "nas",
        items,
        session: { auth: { baseUrl }, sid },
      })
    }

    it("gives each item its file_id as file id, as the tree view of the web app does", async () => {
      const { items } = await synchronize(["101"])

      expect(items).toEqual([
        expect.objectContaining({
          linkData: { connectorId: "nas", fileId: "101" },
          items: [
            expect.objectContaining({
              linkData: { connectorId: "nas", fileId: "882614127090888705" },
            }),
          ],
        }),
      ])
    })

    it("leaves out a pick inside another pick", async () => {
      const { items } = await synchronize(["882614127090888705", "101"])

      expect(items).toEqual([
        expect.objectContaining({
          name: "Books",
          items: [expect.objectContaining({ name: "Dune.epub" })],
        }),
      ])
    })

    it("fails as not found when Synology Drive cannot list a picked folder", async () => {
      const baseUrl = await serve(
        function answerWithoutTheFolderContent(request, response) {
          const { searchParams } = new URL(request.url ?? "/", "http://nas")
          const answer =
            searchParams.get("method") === "list"
              ? { success: false, error: { code: 1002 } }
              : { success: true, data: books }

          answerJson(200, answer)(request, response)
        },
      )

      await expect(
        readSourceErrorCode(
          "synology-drive",
          getSynchronizeAbleLibrarySyncFromItems({
            connectorId: "nas",
            items: ["101"],
            session: { auth: { baseUrl }, sid },
          }),
        ),
      ).resolves.toBe(ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND)
    })
  })
})
