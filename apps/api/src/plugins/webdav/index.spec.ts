import { createHash } from "node:crypto"
import { once } from "node:events"
import {
  createServer,
  type IncomingMessage,
  type RequestListener,
  type ServerResponse,
} from "node:http"
import type { AddressInfo } from "node:net"
import { Readable } from "node:stream"
import { finished } from "node:stream/promises"
import { buffer } from "node:stream/consumers"
import {
  type LibrarySyncDocTypeFor,
  type LinkDocTypeForSource,
  ObokuErrorCode,
  type WebdavConnectorDocType,
} from "@oboku/shared"
import type createNano from "nano"
import { isNonPublicAddressError } from "../../http/publicAddress.js"
import { setPrivateNetworkAllowedHosts } from "../../http/userAddressAgents.js"
import { SyncReport } from "../../library-sync/sync/SyncReport.js"
import { buildMultiStatusXml } from "../../webdav/webdav.xml.js"
import { isSignInRefused } from "../../http/answeredStatus.js"
import { toSourceErrorCode } from "../toSourceErrorCode.js"
import {
  listWebdavDirectory,
  sourcePlugin as webdavSourcePlugin,
} from "./index.js"

const username = "reader"
const password = "webdav-password-1234"
const wrongPassword = "not-the-webdav-password"
const realm = "nas"
const nonce = "5ccc069c403ebaf9f0171e9517f40e41"
const lastModified = new Date("2026-01-01T00:00:00.000Z")

const librarySync: LibrarySyncDocTypeFor<"webdav"> = {
  _id: "data-source",
  _rev: "1-data-source",
  rxdbMeta: { lwt: 0 },
  rx_model: "datasource",
  type: "webdav",
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: null,
  lastSyncedAt: null,
  syncStatus: null,
  data_v2: { connectorId: "connector", directory: "books" },
}

const unauthorizedPage = "<html><body>401 Unauthorized</body></html>"

const booksListing = buildMultiStatusXml([
  {
    href: "/books/",
    displayName: "books",
    isDirectory: true,
    size: 0,
    lastModified,
    mimeType: "",
    etag: null,
  },
  {
    href: "/books/book.epub",
    displayName: "book.epub",
    isDirectory: false,
    size: 1024,
    lastModified,
    mimeType: "application/epub+zip",
    etag: null,
  },
])

const md5 = (value: string) => createHash("md5").update(value).digest("hex")

const readDigestFields = (authorization: string) =>
  new Map(
    Array.from(
      authorization.matchAll(/(\w+)=(?:"([^"]*)"|([^\s,]*))/g),
      ([, name = "", quotedValue, value = ""]): [string, string] => [
        name,
        quotedValue ?? value,
      ],
    ),
  )

const isAuthorizedWithBasic = ({ headers }: IncomingMessage) =>
  headers.authorization ===
  `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`

function isAuthorizedWithDigest({ headers, method, url }: IncomingMessage) {
  if (!headers.authorization?.startsWith("Digest ")) return false

  const fields = readDigestFields(headers.authorization)
  const ha1 = md5(`${username}:${realm}:${password}`)
  const ha2 = md5(`${method}:${url}`)
  const expectedResponse = md5(
    `${ha1}:${nonce}:${fields.get("nc")}:${fields.get("cnonce")}:${fields.get("qop")}:${ha2}`,
  )

  return fields.get("response") === expectedResponse
}

type ServerAuth = {
  scheme: string
  challenge: string
  isAuthorized: (request: IncomingMessage) => boolean
}

const basicAuth: ServerAuth = {
  scheme: "Basic",
  challenge: `Basic realm="${realm}"`,
  isAuthorized: isAuthorizedWithBasic,
}

const digestAuth: ServerAuth = {
  scheme: "Digest",
  challenge: `Digest realm="${realm}", nonce="${nonce}", qop="auth"`,
  isAuthorized: isAuthorizedWithDigest,
}

const isPortAddress = (
  address: string | AddressInfo | null,
): address is AddressInfo => typeof address === "object" && address !== null

async function startBooksServer(
  { challenge, isAuthorized }: ServerAuth,
  listing = booksListing,
) {
  const server = createServer(
    function answerAuthorizedPropfind(request, response) {
      if (!isAuthorized(request)) {
        response.writeHead(401, { "www-authenticate": challenge })
        response.end(unauthorizedPage)

        return
      }

      response.writeHead(207, {
        "content-type": "application/xml; charset=utf-8",
      })
      response.end(listing)
    },
  ).listen(0, "127.0.0.1")

  onTestFinished(async function closeBooksServer() {
    server.close()
    await once(server, "close")
  })

  await once(server, "listening")

  const address = server.address()

  if (!isPortAddress(address)) throw new Error("Not listening on a port")

  return `127.0.0.1:${address.port}`
}

/** A server that sends a book with no end, until its client goes away. */
async function startEndlessBookServer() {
  const server = createServer(function streamUntilClosed(request, response) {
    if (!isAuthorizedWithBasic(request)) {
      response.writeHead(401, { "www-authenticate": basicAuth.challenge })
      response.end()

      return
    }

    response.writeHead(200, { "content-type": "application/epub+zip" })
    const writing = setInterval(function writeChunk() {
      response.write(Buffer.alloc(16 * 1024))
    }, 5)

    response.once("close", function stopWriting() {
      clearInterval(writing)
    })
  }).listen(0, "127.0.0.1")
  const bookRequested = once(server, "request")

  onTestFinished(async function closeEndlessBookServer() {
    server.closeAllConnections()
    server.close()
    await once(server, "close")
  })

  await once(server, "listening")

  const address = server.address()

  if (!isPortAddress(address)) throw new Error("Not listening on a port")

  return { host: `127.0.0.1:${address.port}`, bookRequested }
}

async function startServer(answer: RequestListener) {
  const server = createServer(answer).listen(0, "127.0.0.1")

  onTestFinished(async function closeServer() {
    server.closeAllConnections()
    server.close()
    await once(server, "close")
  })

  await once(server, "listening")

  const address = server.address()

  if (!isPortAddress(address)) throw new Error("Not listening on a port")

  return `127.0.0.1:${address.port}`
}

function redirectToItself(request: IncomingMessage, response: ServerResponse) {
  response.writeHead(302, { location: request.url })
  response.end()
}

function neverAnswer() {}

const readsAsServerUnreachable = (error: unknown) =>
  toSourceErrorCode("webdav", error) ===
  ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE

const createUserDbWithConnector = (url: string) => {
  const connector: WebdavConnectorDocType = {
    id: "connector",
    type: "webdav",
    url,
    username,
    passwordAsSecretId: "password-secret",
  }

  return {
    get: async () => ({ _id: "settings", connectors: [connector] }),
    // Partial fake: getConnectorById only needs `get`.
  } as unknown as createNano.DocumentScope<unknown>
}

const bookLink: LinkDocTypeForSource<"webdav"> = {
  _id: "link",
  _rev: "1-link",
  rxdbMeta: { lwt: 0 },
  rx_model: "link",
  type: "webdav",
  book: "book",
  modifiedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  data: { connectorId: "connector", filePath: "/books/book.epub" },
}

const downloadBookFrom = async (
  host: string,
  providerCredentials = { password },
) => {
  const { stream } = await webdavSourcePlugin.download(
    bookLink,
    providerCredentials,
    createUserDbWithConnector(`http://${host}`),
  )

  if (!(stream instanceof Readable)) throw new Error("Not a Node stream")

  return stream
}

const syncBooksFrom = (host: string, providerCredentials = { password }) =>
  webdavSourcePlugin.sync({
    userName: "user",
    dataSourceId: librarySync._id,
    sourceType: "webdav",
    librarySync,
    providerCredentials,
    syncReport: new SyncReport(librarySync._id, "user"),
    db: createUserDbWithConnector(`http://${host}`),
  })

const readBookMetadataFrom = (
  host: string,
  providerCredentials = { password },
) =>
  webdavSourcePlugin.getFileMetadata({
    link: bookLink,
    providerCredentials,
    db: createUserDbWithConnector(`http://${host}`),
  })

describe("WebDAV source plugin", () => {
  afterEach(function forgetAllowedHosts() {
    setPrivateNetworkAllowedHosts([])
  })

  it.each([basicAuth, digestAuth])(
    "syncs a server that only accepts $scheme auth",
    async (serverAuth) => {
      const host = await startBooksServer(serverAuth)
      setPrivateNetworkAllowedHosts([host])

      const { items } = await syncBooksFrom(host)

      expect(items).toEqual([
        {
          type: "file",
          name: "book.epub",
          modifiedAt: lastModified.toISOString(),
          linkData: {
            connectorId: "connector",
            filePath: "/books/book.epub",
            fileSize: 1024,
            fileModifiedAt: lastModified.toISOString(),
          },
        },
      ])
    },
  )

  it.each([
    {
      statedFact: "its size only",
      prop: "<D:getcontentlength>1024</D:getcontentlength>",
    },
    {
      statedFact: "its date only",
      prop: `<D:getlastmodified>${lastModified.toUTCString()}</D:getlastmodified>`,
    },
  ])(
    "reports the size and date of a file as absent when its server states $statedFact",
    async ({ prop }) => {
      const listing = `<?xml version="1.0" encoding="UTF-8"?>
<D:multistatus xmlns:D="DAV:">
  <D:response>
    <D:href>/books/</D:href>
    <D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>
  </D:response>
  <D:response>
    <D:href>/books/book.epub</D:href>
    <D:propstat><D:prop><D:resourcetype/><D:getcontenttype>application/epub+zip</D:getcontenttype>${prop}</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>
  </D:response>
</D:multistatus>`
      const host = await startBooksServer(basicAuth, listing)
      setPrivateNetworkAllowedHosts([host])

      const { items } = await syncBooksFrom(host)

      expect(items.map(({ linkData }) => linkData)).toStrictEqual([
        {
          connectorId: "connector",
          filePath: "/books/book.epub",
          fileSize: undefined,
          fileModifiedAt: undefined,
        },
      ])
    },
  )

  it.each([basicAuth, digestAuth])(
    "downloads from a server that only accepts $scheme auth",
    async (serverAuth) => {
      const host = await startBooksServer(serverAuth)
      setPrivateNetworkAllowedHosts([host])

      const stream = await downloadBookFrom(host)

      expect((await buffer(stream)).toString()).toBe(booksListing)
    },
  )

  it("stops the server's answer once the stream it gave is destroyed", async () => {
    const { host, bookRequested } = await startEndlessBookServer()
    setPrivateNetworkAllowedHosts([host])
    const stream = await downloadBookFrom(host)
    const [, bookResponse] = await bookRequested
    await once(stream, "data")

    stream.destroy()

    await once(bookResponse, "close")
  })

  it("fails the stream it gave once the server drops the connection mid-file", async () => {
    const { host, bookRequested } = await startEndlessBookServer()
    setPrivateNetworkAllowedHosts([host])
    const stream = await downloadBookFrom(host)
    const [, bookResponse] = await bookRequested
    await once(stream, "data")

    const streamFinished = finished(stream)
    bookResponse.socket.destroy()

    await expect(streamFinished).rejects.toThrow()
  })

  it.each([basicAuth, digestAuth])(
    "refuses a sync when a server that only accepts $scheme auth refuses the password",
    async (serverAuth) => {
      const host = await startBooksServer(serverAuth)
      setPrivateNetworkAllowedHosts([host])

      await expect(
        syncBooksFrom(host, { password: wrongPassword }),
      ).rejects.toSatisfy(isSignInRefused)
    },
  )

  it.each([basicAuth, digestAuth])(
    "refuses a metadata read when a server that only accepts $scheme auth refuses the password",
    async (serverAuth) => {
      const host = await startBooksServer(serverAuth)
      setPrivateNetworkAllowedHosts([host])

      await expect(
        readBookMetadataFrom(host, { password: wrongPassword }),
      ).rejects.toSatisfy(isSignInRefused)
    },
  )

  it.each([basicAuth, digestAuth])(
    "refuses a download when a server that only accepts $scheme auth refuses the password, instead of passing on its error page",
    async (serverAuth) => {
      const host = await startBooksServer(serverAuth)
      setPrivateNetworkAllowedHosts([host])

      await expect(
        downloadBookFrom(host, { password: wrongPassword }),
      ).rejects.toSatisfy(isSignInRefused)
    },
  )

  it("refuses a server on a private network the instance does not allow", async () => {
    const host = await startBooksServer(basicAuth)

    await expect(syncBooksFrom(host)).rejects.toSatisfy(isNonPublicAddressError)
  })

  it("fails a sync as server unreachable when the server redirects with no end", async () => {
    const host = await startServer(redirectToItself)
    setPrivateNetworkAllowedHosts([host])

    await expect(syncBooksFrom(host)).rejects.toSatisfy(
      readsAsServerUnreachable,
    )
  })

  it("fails a listing as server unreachable once its deadline passes", async () => {
    const host = await startServer(neverAnswer)
    setPrivateNetworkAllowedHosts([host])

    await expect(
      listWebdavDirectory({
        url: `http://${host}`,
        username,
        password,
        path: "/",
        signal: AbortSignal.timeout(50),
      }),
    ).rejects.toSatisfy(readsAsServerUnreachable)
  })
})
