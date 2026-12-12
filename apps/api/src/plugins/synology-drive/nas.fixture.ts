import { once } from "node:events"
import {
  createServer,
  type IncomingHttpHeaders,
  type ServerResponse,
} from "node:http"
import type { AddressInfo } from "node:net"

export const NAS_USERNAME = "reader"
export const NAS_PASSWORD = "dsm-password-1234"
export const NAS_SID = "dsm-session-id-9012"
export const NAS_DUNE_BYTES = "dune epub bytes"

export const NAS_BOOKS_FOLDER = {
  file_id: "7",
  name: "Books",
  display_path: "/mydrive/Books",
  type: "dir",
}

export const NAS_DUNE_FILE = {
  file_id: "42",
  name: "Dune (1965).epub",
  display_path: "/mydrive/Books/Dune (1965).epub",
  type: "file",
  size: NAS_DUNE_BYTES.length,
  mime_type: "application/epub+zip",
}

const FOLDER_ITEMS: Record<string, unknown[]> = {
  "/mydrive/": [NAS_BOOKS_FOLDER],
  [`id:${NAS_BOOKS_FOLDER.file_id}`]: [NAS_DUNE_FILE],
}

const ITEMS: Record<string, unknown> = {
  [`id:${NAS_BOOKS_FOLDER.file_id}`]: NAS_BOOKS_FOLDER,
  [`id:${NAS_DUNE_FILE.file_id}`]: NAS_DUNE_FILE,
}

/** DSM's codes for a wrong account or password, and for an unknown session. */
const WRONG_PASSWORD_ERROR_CODE = 400
const UNKNOWN_SESSION_ERROR_CODE = 119
/** File Station's code for a missing file. */
const MISSING_ITEM_ERROR_CODE = 408

const answerJson = (response: ServerResponse, payload: unknown) => {
  response.writeHead(200, { "content-type": "application/json" })
  response.end(JSON.stringify(payload))
}

const success = (data: unknown) => ({ success: true, data })

const failure = (code: number) => ({ success: false, error: { code } })

function answerAsNas(params: URLSearchParams, response: ServerResponse) {
  if (params.get("api") === "SYNO.API.Auth") {
    const isPasswordRight =
      params.get("account") === NAS_USERNAME &&
      params.get("passwd") === NAS_PASSWORD

    answerJson(
      response,
      isPasswordRight
        ? success({ sid: NAS_SID })
        : failure(WRONG_PASSWORD_ERROR_CODE),
    )

    return
  }

  if (params.get("_sid") !== NAS_SID) {
    answerJson(response, failure(UNKNOWN_SESSION_ERROR_CODE))

    return
  }

  if (params.get("api") === "SYNO.SynologyDrive.TeamFolders") {
    answerJson(response, success({ items: [] }))

    return
  }

  const path = params.get("path") ?? ""

  switch (params.get("method")) {
    case "list": {
      const items = FOLDER_ITEMS[path]

      answerJson(
        response,
        items ? success({ items }) : failure(MISSING_ITEM_ERROR_CODE),
      )

      return
    }
    case "get": {
      const item = ITEMS[path]

      answerJson(
        response,
        item ? success(item) : failure(MISSING_ITEM_ERROR_CODE),
      )

      return
    }
    case "download":
      response.writeHead(200, {
        "content-type": NAS_DUNE_FILE.mime_type,
        "content-length": String(NAS_DUNE_BYTES.length),
      })
      response.end(NAS_DUNE_BYTES)

      return
    default:
      answerJson(response, failure(MISSING_ITEM_ERROR_CODE))
  }
}

const isPortAddress = (
  address: string | AddressInfo | null,
): address is AddressInfo => typeof address === "object" && address !== null

/**
 * A Synology NAS with the account `NAS_USERNAME`, whose My Drive holds
 * `NAS_BOOKS_FOLDER`, which holds `NAS_DUNE_FILE`. `onRequest` receives the
 * query of each request, and `onRequestHeaders` its headers.
 */
export async function startNas() {
  const onRequest = vi.fn<(query: Record<string, string>) => void>()
  const onRequestHeaders = vi.fn<(headers: IncomingHttpHeaders) => void>()
  const server = createServer(function answerRequest(request, response) {
    const params = new URL(request.url ?? "", "http://nas").searchParams

    onRequest(Object.fromEntries(params))
    onRequestHeaders(request.headers)
    answerAsNas(params, response)
  }).listen(0, "127.0.0.1")

  onTestFinished(async function closeNas() {
    server.closeAllConnections()
    server.close()
    await once(server, "close")
  })

  await once(server, "listening")

  const address = server.address()

  if (!isPortAddress(address)) throw new Error("Not listening on a port")

  const host = `127.0.0.1:${address.port}`

  return { host, origin: `http://${host}`, onRequest, onRequestHeaders }
}
