import { once } from "node:events"
import {
  createServer,
  type IncomingMessage,
  type RequestListener,
  type Server,
  type ServerResponse,
} from "node:http"
import type { AddressInfo } from "node:net"
import { ObokuErrorCode } from "@oboku/shared"
import { setPrivateNetworkRequestsAllowed } from "../../../http/userAddressAgents.js"
import { readSourceErrorCode } from "../../plugins/throwSourceError.fixture.js"
import { getSynchronizeAbleLibrarySync } from "./client.js"

const sid = "dsm-session-id-9012"
const SYNOLOGY_UNKNOWN_ERROR = 100
const SYNOLOGY_NO_SUCH_API = 102
const SYNOLOGY_SESSION_TIMEOUT = 106

function answerJson(status: number, payload: unknown): RequestListener {
  return function answerWithJson(_request, response) {
    response.writeHead(status, { "content-type": "application/json" })
    response.end(JSON.stringify(payload))
  }
}

const isPortAddress = (
  address: string | AddressInfo | null,
): address is AddressInfo => typeof address === "object" && address !== null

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

  describe("getSynchronizeAbleLibrarySync of picks", () => {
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

      return getSynchronizeAbleLibrarySync({
        connectorId: "nas",
        everything: false,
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
          getSynchronizeAbleLibrarySync({
            connectorId: "nas",
            everything: false,
            items: ["101"],
            session: { auth: { baseUrl }, sid },
          }),
        ),
      ).resolves.toBe(ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND)
    })
  })

  describe("getSynchronizeAbleLibrarySync of Everything", () => {
    const books = { file_id: 101, name: "Books", type: "dir" }
    const dune = { file_id: 102, name: "Dune.epub", type: "file" }
    const shared = { file_id: 201, name: "Shared", type: "dir" }
    const foundation = { file_id: 202, name: "Foundation.epub", type: "file" }
    const folderItemsByPath: Record<string, unknown[]> = {
      "/mydrive/": [books],
      "id:101": [dune],
      "id:201": [foundation],
    }

    const synchronize = async (teamFoldersAnswer: unknown) => {
      const baseUrl = await serve(function answerAsDrive(request, response) {
        const { searchParams } = new URL(request.url ?? "/", "http://nas")
        const answer =
          searchParams.get("api") === "SYNO.SynologyDrive.TeamFolders"
            ? teamFoldersAnswer
            : {
                success: true,
                data: {
                  items: folderItemsByPath[searchParams.get("path") ?? ""],
                },
              }

        answerJson(200, answer)(request, response)
      })

      return getSynchronizeAbleLibrarySync({
        connectorId: "nas",
        everything: true,
        items: [],
        session: { auth: { baseUrl }, sid },
      })
    }

    it("covers every item at the top of My Drive and every team folder", async () => {
      const { items, isPartial } = await synchronize({
        success: true,
        data: { items: [shared] },
      })

      expect(isPartial).toBe(false)
      expect(items).toEqual([
        expect.objectContaining({
          name: "Books",
          items: [expect.objectContaining({ name: "Dune.epub" })],
        }),
        expect.objectContaining({
          name: "Shared",
          items: [expect.objectContaining({ name: "Foundation.epub" })],
        }),
      ])
    })

    it("covers My Drive alone, as a partial listing, when Synology Drive fails to list the team folders", async () => {
      const { items, isPartial } = await synchronize({
        success: false,
        error: { code: SYNOLOGY_UNKNOWN_ERROR },
      })

      expect(isPartial).toBe(true)
      expect(items).toEqual([expect.objectContaining({ name: "Books" })])
    })

    it("covers My Drive alone, as a full listing, when Synology Drive has no team folders API", async () => {
      const { items, isPartial } = await synchronize({
        success: false,
        error: { code: SYNOLOGY_NO_SUCH_API },
      })

      expect(isPartial).toBe(false)
      expect(items).toEqual([expect.objectContaining({ name: "Books" })])
    })

    it("fails when DSM ends the session while it lists the team folders", async () => {
      await expect(
        synchronize({
          success: false,
          error: { code: SYNOLOGY_SESSION_TIMEOUT },
        }),
      ).rejects.toThrow("DSM ended the session")
    })
  })
})
