import type { INestApplication } from "@nestjs/common"
import { ObokuErrorCode } from "@oboku/shared"
import request from "supertest"
import type { App } from "supertest/types.js"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RemoteRequestError } from "../../http/remoteRequestError.js"
import { setPrivateNetworkRequestsAllowed } from "../../http/userAddressAgents.js"
import {
  answerJson,
  createSynologyRoutesApp,
  READER_SESSION,
  startNas,
} from "../synology/synologyRoutes.fixture.js"
import { SynologyFileStationController } from "./synology-file-station.controller.js"

const { signInSynologyFileStation } = vi.hoisted(
  function createSynologySpies() {
    return { signInSynologyFileStation: vi.fn() }
  },
)

vi.mock("./client.js", async function mockSynologySignIn(importOriginal) {
  return {
    ...(await importOriginal<typeof import("./client.js")>()),
    signInSynologyFileStation,
  }
})

const NAS_CONNECTION = {
  url: "https://nas.example.com:5001",
  username: "reader",
  providerCredentials: { password: "dsm-password" },
  allowSelfSigned: true,
}

const DSM_SESSION_ID = "dsm-session-id"

const BOOK_BYTES = "epub bytes"

const BOOK_ITEM = {
  additional: { size: BOOK_BYTES.length, time: { mtime: 1369730925 } },
  isdir: false,
  name: "Dune.epub",
  path: "/books/Dune.epub",
}

const BOOK_BROWSE_ITEM = {
  hasChildren: false,
  name: "Dune.epub",
  path: "/books/Dune.epub",
  type: "file",
}

const RECYCLE_BIN = { isdir: true, name: "#recycle", path: "/books/#recycle" }

/**
 * A NAS whose folders hold the book and the recycle bin, which reads the book
 * and downloads it as `BOOK_BYTES`, with their length unless
 * `statesDownloadLength` is false. It answers each other request with
 * `listAnswer` when given.
 */
function startNasWithBook({
  statesDownloadLength = true,
  listAnswer,
}: {
  statesDownloadLength?: boolean
  listAnswer?: unknown
} = {}) {
  return startNas(function answerFileStationRequest(params, response) {
    if (params.method === "download") {
      response.writeHead(200, {
        "content-type": "application/octet-stream",
        ...(statesDownloadLength && { "content-length": BOOK_BYTES.length }),
      })
      response.end(BOOK_BYTES)

      return
    }

    const answers: Record<string, unknown> = {
      getinfo: { success: true, data: { files: [BOOK_ITEM] } },
      list: {
        success: true,
        data: { files: [RECYCLE_BIN, BOOK_ITEM], offset: 0, total: 2 },
      },
      list_share: {
        success: true,
        data: {
          shares: [{ isdir: true, name: "books", path: "/books" }],
          offset: 0,
          total: 1,
        },
      },
    }

    answerJson(response, listAnswer ?? answers[params.method ?? ""])
  })
}

describe("SynologyFileStationController", () => {
  let app: INestApplication<App>
  const reserveWithinQuotas = vi.fn()
  const adjust = vi.fn()

  const postToRoute = (route: string, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post(`/connectors/synology-file-station/${route}`)
      .set("Authorization", `Bearer ${READER_SESSION}`)
      .send(body)

  beforeEach(async () => {
    signInSynologyFileStation.mockResolvedValue({ sid: DSM_SESSION_ID })
    reserveWithinQuotas.mockResolvedValue("reserved")
    adjust.mockResolvedValue(undefined)

    app = await createSynologyRoutesApp({
      controller: SynologyFileStationController,
      quotaUsage: { reserveWithinQuotas, adjust },
    })
  })

  afterEach(async () => {
    await app.close()
    vi.clearAllMocks()
  })

  it("signs in to the NAS of the connector the app sends, and answers the session's id", async () => {
    const response = await postToRoute("sign-in", NAS_CONNECTION)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ sid: DSM_SESSION_ID })
    expect(signInSynologyFileStation).toHaveBeenCalledWith(
      {
        baseUrl: NAS_CONNECTION.url,
        username: NAS_CONNECTION.username,
        password: "dsm-password",
      },
      { allowSelfSigned: true, signal: expect.any(AbortSignal) },
    )
  })

  it("answers 400 when the NAS refuses the sign-in", async () => {
    signInSynologyFileStation.mockRejectedValue(
      new RemoteRequestError("refused", "DSM refused the sign-in"),
    )

    const response = await postToRoute("sign-in", NAS_CONNECTION)

    expect(response.status).toBe(400)
    expect(response.body).toEqual({
      errors: [
        { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED },
      ],
    })
  })

  describe("with a NAS on a private network", () => {
    const toSessionBody = (nasUrl: string) => ({
      url: nasUrl,
      sid: DSM_SESSION_ID,
      allowSelfSigned: true,
    })

    beforeEach(() => {
      setPrivateNetworkRequestsAllowed(true)
    })

    afterEach(() => {
      setPrivateNetworkRequestsAllowed(false)
    })

    it("lists the shared folders without a folder path", async () => {
      const nas = await startNasWithBook()

      const response = await postToRoute("files/list", toSessionBody(nas.url))

      expect(response.status).toBe(200)
      expect(response.body).toEqual({
        items: [
          { hasChildren: true, name: "books", path: "/books", type: "folder" },
        ],
      })
      expect(nas.receiveRequest).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          method: "list_share",
          _sid: DSM_SESSION_ID,
        }),
        expect.anything(),
      )
    })

    it("lists a folder by its path, without the recycle bin", async () => {
      const nas = await startNasWithBook()

      const response = await postToRoute("files/list", {
        ...toSessionBody(nas.url),
        folderPath: "/books",
      })

      expect(response.status).toBe(200)
      expect(response.body).toEqual({ items: [BOOK_BROWSE_ITEM] })
      expect(nas.receiveRequest).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          method: "list",
          folder_path: '"/books"',
          _sid: DSM_SESSION_ID,
        }),
        expect.anything(),
      )
    })

    it("answers 400 to a folder path that does not start at a shared folder, reaching no NAS", async () => {
      const nas = await startNasWithBook()

      const response = await postToRoute("files/list", {
        ...toSessionBody(nas.url),
        folderPath: "books",
      })

      expect(response.status).toBe(400)
      expect(nas.receiveRequest).not.toHaveBeenCalled()
    })

    it("reads one file of the NAS by its path", async () => {
      const nas = await startNasWithBook()

      const response = await postToRoute("files/get", {
        ...toSessionBody(nas.url),
        path: BOOK_ITEM.path,
      })

      expect(response.status).toBe(200)
      expect(response.body).toEqual(BOOK_BROWSE_ITEM)
      expect(nas.receiveRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "getinfo",
          path: '["/books/Dune.epub"]',
        }),
        expect.anything(),
      )
    })

    it.each([
      {
        answer: "for the path",
        listAnswer: {
          success: true,
          data: { files: [{ code: 408, path: "/books/Dune.epub" }] },
        },
      },
      {
        answer: "for the request",
        listAnswer: { success: false, error: { code: 408 } },
      },
    ])(
      "answers 404 when the NAS answers that no such file exists $answer",
      async ({ listAnswer }) => {
        const nas = await startNasWithBook({ listAnswer })

        const response = await postToRoute("files/get", {
          ...toSessionBody(nas.url),
          path: BOOK_ITEM.path,
        })

        expect(response.status).toBe(404)
        expect(response.body).toEqual({
          errors: [{ code: ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND }],
        })
      },
    )

    it("answers 400, as to a refused sign-in, when the NAS ended the session", async () => {
      const nas = await startNasWithBook({
        listAnswer: { success: false, error: { code: 119 } },
      })

      const response = await postToRoute("files/list", toSessionBody(nas.url))

      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        errors: [
          { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED },
        ],
      })
    })

    it("downloads a file by its path in one request, reserving the length the download states on the reader's quota", async () => {
      const nas = await startNasWithBook()

      const response = await postToRoute("files/download", {
        ...toSessionBody(nas.url),
        path: BOOK_ITEM.path,
      }).responseType("blob")

      expect(response.status).toBe(200)
      expect(response.body.toString()).toBe(BOOK_BYTES)
      expect(nas.receiveRequest).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          api: "SYNO.FileStation.Download",
          mode: '"download"',
          path: '["/books/Dune.epub"]',
          _sid: DSM_SESSION_ID,
        }),
        expect.objectContaining({ "accept-encoding": "identity" }),
      )
      expect(reserveWithinQuotas).toHaveBeenCalledWith(
        expect.objectContaining({ bytes: BOOK_BYTES.length }),
      )
    })

    it("reads the size of the file when the download states no length", async () => {
      const nas = await startNasWithBook({ statesDownloadLength: false })

      const response = await postToRoute("files/download", {
        ...toSessionBody(nas.url),
        path: BOOK_ITEM.path,
      }).responseType("blob")

      expect(response.status).toBe(200)
      expect(response.body.toString()).toBe(BOOK_BYTES)
      expect(nas.receiveRequest).toHaveBeenLastCalledWith(
        expect.objectContaining({ method: "getinfo" }),
        expect.anything(),
      )
      expect(reserveWithinQuotas).toHaveBeenCalledWith(
        expect.objectContaining({ bytes: BOOK_ITEM.additional.size }),
      )
    })
  })
})
