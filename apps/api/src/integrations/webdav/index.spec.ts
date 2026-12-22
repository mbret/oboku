import { createHash } from "node:crypto"
import { EventEmitter, once } from "node:events"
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
import { RESPONSE_TIMEOUT_MS } from "../../http/userAddressRequest.js"
import { SyncReport } from "../../library-sync/sync/SyncReport.js"
import {
  buildMultiStatusXml,
  type ResourceInfo,
} from "../../webdav/webdav.xml.js"
import { isRefused } from "../../http/remoteRequestError.js"
import { readSourceErrorCode } from "../plugins/throwSourceError.fixture.js"
import type { SynchronizeAbleItem } from "../plugins/types.js"
import { sourcePlugin as webdavSourcePlugin } from "./index.js"
import { listWebdavDirectory } from "./listWebdavDirectory.js"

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
  data_v2: { connectorId: "connector", items: ["/books"] },
}

const unauthorizedPage = "<html><body>401 Unauthorized</body></html>"

const toFolderResource = (href: string): ResourceInfo => ({
  href,
  displayName: href.split("/").findLast(Boolean) ?? "",
  isDirectory: true,
  size: 0,
  lastModified,
  mimeType: "",
  etag: null,
})

const toBookResource = (href: string): ResourceInfo => ({
  href,
  displayName: href.split("/").findLast(Boolean) ?? "",
  isDirectory: false,
  size: 1024,
  lastModified,
  mimeType: "application/epub+zip",
  etag: null,
})

const booksListing = buildMultiStatusXml([
  toFolderResource("/books/"),
  toBookResource("/books/book.epub"),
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

  return { server, host: `127.0.0.1:${address.port}` }
}

async function startBooksServer(
  { challenge, isAuthorized }: ServerAuth,
  listing = booksListing,
) {
  const { host } = await startServer(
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
  )

  return host
}

const withoutTrailingSlash = (path: string) => path.replace(/(.)\/$/, "$1")

/**
 * A server that answers each folder of `folders`, named by its decoded path
 * from the server's root, with the folder itself first, then its content. It
 * answers an item alone to a request of depth 0, and 404 to a path that it
 * does not hold. `receivePath` gets the decoded path of each request.
 */
async function startLibraryServer(
  folders: Record<string, ReadonlyArray<ResourceInfo>>,
) {
  const receivePath = vi.fn<(path: string) => void>()
  const resourcesByPath = new Map(
    [
      ...Object.keys(folders).map((path) => toFolderResource(`${path}/`)),
      ...Object.values(folders).flat(),
    ].map((resource) => [withoutTrailingSlash(resource.href), resource]),
  )
  const { host } = await startServer(
    function answerPropfindOfPath(request, response) {
      const path = withoutTrailingSlash(
        decodeURIComponent(new URL(request.url ?? "", "http://host").pathname),
      )
      receivePath(path)
      const resource = resourcesByPath.get(path)

      if (!resource) {
        response.writeHead(404)
        response.end()

        return
      }

      const isItemRead = request.headers.depth === "0"
      const resources = isItemRead
        ? [resource]
        : [resource, ...(folders[path] ?? [])]

      response.writeHead(207, {
        "content-type": "application/xml; charset=utf-8",
      })
      response.end(buildMultiStatusXml(resources))
    },
  )

  return { host, receivePath }
}

/** A server whose WebDAV root is at `/dav`, with names that a URL encodes. */
const LIBRARY_FOLDERS = {
  "/dav": [
    toFolderResource("/dav/My Books/"),
    {
      ...toBookResource("/dav/backup.db"),
      mimeType: "application/octet-stream",
    },
  ],
  "/dav/My Books": [toBookResource("/dav/My Books/Dune (1965).epub")],
}

const DUNE_SYNC_ITEM: SynchronizeAbleItem<"webdav"> = {
  type: "file",
  name: "Dune (1965).epub",
  modifiedAt: lastModified.toISOString(),
  linkData: {
    connectorId: "connector",
    filePath: "/My Books/Dune (1965).epub",
    fileSize: 1024,
    fileModifiedAt: lastModified.toISOString(),
  },
}

const MY_BOOKS_SYNC_ITEM: SynchronizeAbleItem<"webdav"> = {
  type: "folder",
  name: "My Books",
  modifiedAt: lastModified.toISOString(),
  linkData: { connectorId: "connector", filePath: "/My Books" },
  items: [DUNE_SYNC_ITEM],
}

/** A server that sends a book with no end, until its client goes away. */
async function startEndlessBookServer() {
  const { server, host } = await startServer(
    function streamUntilClosed(request, response) {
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
    },
  )

  return { host, bookRequested: once(server, "request") }
}

const BOOK_BYTES = "epub bytes"

const describeBook = (href: string, size: number) =>
  buildMultiStatusXml([
    {
      href,
      displayName: "book.epub",
      isDirectory: false,
      size,
      lastModified,
      mimeType: "application/epub+zip",
      etag: null,
    },
  ])

/**
 * A server that sends `BOOK_BYTES` for a GET, with their length unless
 * `isLengthStated` is false, and describes the book for any other request,
 * with its size unless `isSizeStated` is false. `receiveRequest` gets the
 * method of each request.
 */
async function startBookServer({
  isLengthStated = true,
  isSizeStated = true,
}: {
  isLengthStated?: boolean
  isSizeStated?: boolean
} = {}) {
  const receiveRequest = vi.fn()
  const { host } = await startServer(
    function answerBookRequest(request, response) {
      receiveRequest(request.method)

      if (request.method === "GET") {
        response.writeHead(200, {
          "content-type": "application/epub+zip",
          ...(isLengthStated && { "content-length": BOOK_BYTES.length }),
        })
        response.end(BOOK_BYTES)

        return
      }

      response.writeHead(207, {
        "content-type": "application/xml; charset=utf-8",
      })
      response.end(
        describeBook(request.url ?? "/", isSizeStated ? BOOK_BYTES.length : 0),
      )
    },
  )

  return { host, receiveRequest }
}

function redirectToItself(request: IncomingMessage, response: ServerResponse) {
  response.writeHead(302, { location: request.url })
  response.end()
}

function neverAnswer() {}

function answerSignInPage(_request: IncomingMessage, response: ServerResponse) {
  response.writeHead(200, { "content-type": "text/html" })
  response.end("<html><body>Sign in</body></html>")
}

const createUserDbWithConnector = (
  url: string,
  links: ReadonlyArray<LinkDocTypeForSource<"webdav">> = [],
) => {
  const connector: WebdavConnectorDocType = {
    id: "connector",
    type: "webdav",
    url,
    username,
    passwordAsSecretId: "password-secret",
  }

  return {
    get: async () => ({ _id: "settings", connectors: [connector] }),
    find: async () => ({ docs: links, bookmark: "nil" }),
    fetchRevs: async ({ keys }: { keys: string[] }) => ({
      offset: 0,
      total_rows: keys.length,
      rows: keys.map((key) => ({ id: key, key, value: { rev: "1-book" } })),
    }),
    // Partial fake: the plugin reads the connector, the links and the states of their books.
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

const streamProxiedBookFrom = (host: string) => {
  const { streamProxiedFile } = webdavSourcePlugin

  if (!streamProxiedFile) throw new Error("WebDAV streams no proxied file")

  return streamProxiedFile({
    link: bookLink,
    providerCredentials: { password },
    db: createUserDbWithConnector(`http://${host}`),
  })
}

const syncLibraryFrom = ({
  url,
  data_v2 = librarySync.data_v2,
  providerCredentials = { password },
}: {
  url: string
  data_v2?: LibrarySyncDocTypeFor<"webdav">["data_v2"]
  providerCredentials?: { password: string }
}) =>
  webdavSourcePlugin.sync({
    userName: "user",
    dataSourceId: librarySync._id,
    sourceType: "webdav",
    librarySync: { ...librarySync, data_v2 },
    providerCredentials,
    syncReport: new SyncReport(librarySync._id, "user"),
    db: createUserDbWithConnector(url),
  })

const toDuneLink = (id: string, filePath: string, fileSize = 1024) => ({
  ...bookLink,
  _id: id,
  book: `book-of-${id}`,
  data: {
    connectorId: "connector",
    filePath,
    fileSize,
    fileModifiedAt: lastModified.toISOString(),
  },
})

const findMovedLinksFrom = ({
  url,
  data_v2,
  links,
}: {
  url: string
  data_v2: LibrarySyncDocTypeFor<"webdav">["data_v2"]
  links: ReadonlyArray<LinkDocTypeForSource<"webdav">>
}) =>
  webdavSourcePlugin.findMovedLinks(
    { files: [DUNE_SYNC_ITEM], bookFiles: [DUNE_SYNC_ITEM] },
    {
      userName: "user",
      dataSourceId: librarySync._id,
      sourceType: "webdav",
      librarySync: { ...librarySync, data_v2 },
      providerCredentials: { password },
      syncReport: new SyncReport(librarySync._id, "user"),
      db: createUserDbWithConnector(url, links),
    },
  )

const syncBooksFrom = (host: string, providerCredentials = { password }) =>
  syncLibraryFrom({ url: `http://${host}`, providerCredentials })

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
          type: "folder",
          name: "books",
          modifiedAt: lastModified.toISOString(),
          linkData: { connectorId: "connector", filePath: "/books" },
          items: [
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
          ],
        },
      ])
    },
  )

  it("syncs Everything: each supported item at the connector's URL, with the items under it, named by their decoded path from that URL", async () => {
    const { host } = await startLibraryServer(LIBRARY_FOLDERS)
    setPrivateNetworkAllowedHosts([host])

    const { items } = await syncLibraryFrom({
      url: `http://${host}/dav`,
      data_v2: { connectorId: "connector", everything: true, items: [] },
    })

    expect(items).toEqual([MY_BOOKS_SYNC_ITEM])
  })

  it("syncs each pick once, and leaves a pick inside a picked folder to that folder", async () => {
    const { host } = await startLibraryServer(LIBRARY_FOLDERS)
    setPrivateNetworkAllowedHosts([host])

    const { items } = await syncLibraryFrom({
      url: `http://${host}/dav`,
      data_v2: {
        connectorId: "connector",
        items: ["/My Books/Dune (1965).epub", "/My Books", "/My Books"],
      },
    })

    expect(items).toEqual([MY_BOOKS_SYNC_ITEM])
  })

  it("syncs a picked file alone", async () => {
    const { host } = await startLibraryServer(LIBRARY_FOLDERS)
    setPrivateNetworkAllowedHosts([host])

    const { items } = await syncLibraryFrom({
      url: `http://${host}/dav`,
      data_v2: {
        connectorId: "connector",
        items: [DUNE_SYNC_ITEM.linkData.filePath],
      },
    })

    expect(items).toEqual([DUNE_SYNC_ITEM])
  })

  it("fails a sync as not found when the server no longer finds a pick", async () => {
    const { host } = await startLibraryServer(LIBRARY_FOLDERS)
    setPrivateNetworkAllowedHosts([host])

    await expect(
      readSourceErrorCode(
        "webdav",
        syncLibraryFrom({
          url: `http://${host}/dav`,
          data_v2: { connectorId: "connector", items: ["/Gone"] },
        }),
      ),
    ).resolves.toBe(ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND)
  })

  it("finds the book file of a file that moved within Everything, and asks the server about no old path", async () => {
    const { host, receivePath } = await startLibraryServer(LIBRARY_FOLDERS)
    setPrivateNetworkAllowedHosts([host])
    const link = toDuneLink("dune", "/Old/Dune.epub")

    const movedLinks = await findMovedLinksFrom({
      url: `http://${host}/dav`,
      data_v2: { connectorId: "connector", everything: true, items: [] },
      links: [link],
    })

    expect(movedLinks).toEqual([{ link, linkData: DUNE_SYNC_ITEM.linkData }])
    expect(receivePath).not.toHaveBeenCalled()
  })

  it("asks the server only about the old paths outside the picks of a library sync", async () => {
    const { host, receivePath } = await startLibraryServer(LIBRARY_FOLDERS)
    setPrivateNetworkAllowedHosts([host])
    const movedLink = toDuneLink("dune", "/Old/Dune.epub")

    const movedLinks = await findMovedLinksFrom({
      url: `http://${host}/dav`,
      data_v2: { connectorId: "connector", items: ["/My Books"] },
      links: [movedLink, toDuneLink("emma", "/My Books/Emma.epub", 2048)],
    })

    expect(movedLinks).toEqual([
      { link: movedLink, linkData: DUNE_SYNC_ITEM.linkData },
    ])
    expect(receivePath.mock.calls).toEqual([["/dav/Old/Dune.epub"]])
  })

  it("refuses a library sync that covers neither Everything nor a pick", async () => {
    await expect(
      syncLibraryFrom({
        url: "http://127.0.0.1",
        data_v2: { connectorId: "connector", items: [] },
      }),
    ).rejects.toThrow("library sync not found or invalid")
  })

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
      const filesOfPickedFolder = items.flatMap((item) => item.items ?? [])

      expect(filesOfPickedFolder.map(({ linkData }) => linkData)).toStrictEqual(
        [
          {
            connectorId: "connector",
            filePath: "/books/book.epub",
            fileSize: undefined,
            fileModifiedAt: undefined,
          },
        ],
      )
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

  it("ends the request of a download that the server refuses with an answer it keeps open", async () => {
    const { server, host } = await startServer(
      function refuseWithOpenAnswer(_request, response) {
        response.writeHead(404)
        response.write("Not found")
      },
    )
    setPrivateNetworkAllowedHosts([host])
    const bookRequested = once(server, "request")

    const failure = readSourceErrorCode("webdav", downloadBookFrom(host))
    const [, bookResponse] = await bookRequested
    const answerEnded = once(bookResponse, "close")

    await expect(failure).resolves.toBe(ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND)
    await answerEnded
  })

  describe("once a server takes longer than it may take to answer", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it("fails a download that the server did not answer as server unreachable, ending the request", async () => {
      const { server, host } = await startServer(neverAnswer)
      setPrivateNetworkAllowedHosts([host])
      const bookRequested = once(server, "request")

      const failure = readSourceErrorCode("webdav", downloadBookFrom(host))
      const [, bookResponse] = await bookRequested
      const requestEnded = once(bookResponse, "close")
      vi.advanceTimersByTime(RESPONSE_TIMEOUT_MS)

      await expect(failure).resolves.toBe(
        ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
      )
      await requestEnded
    })

    it("keeps a download that the server answered", async () => {
      const { server, host } = await startServer(
        function startBook(_request, response) {
          response.writeHead(200, { "content-type": "application/epub+zip" })
          response.write("epub")
        },
      )
      setPrivateNetworkAllowedHosts([host])
      const bookRequested = once(server, "request")
      const stream = await downloadBookFrom(host)
      const [, bookResponse] = await bookRequested
      vi.advanceTimersByTime(RESPONSE_TIMEOUT_MS)

      bookResponse.end(" bytes")

      expect((await buffer(stream)).toString()).toBe(BOOK_BYTES)
    })
  })

  it("streams a proxied book in one request when the server's download states its length, whatever size its metadata states", async () => {
    const { host, receiveRequest } = await startBookServer({
      isSizeStated: false,
    })
    setPrivateNetworkAllowedHosts([host])

    const { stream, expectedSize } = await streamProxiedBookFrom(host)

    expect((await buffer(stream)).toString()).toBe(BOOK_BYTES)
    expect(expectedSize).toBe(BOOK_BYTES.length)
    expect(receiveRequest).toHaveBeenCalledExactlyOnceWith("GET")
  })

  it("reads the metadata of a proxied book and expects the size it states when the server's download states no length", async () => {
    const { host, receiveRequest } = await startBookServer({
      isLengthStated: false,
    })
    setPrivateNetworkAllowedHosts([host])

    const { stream, expectedSize } = await streamProxiedBookFrom(host)

    expect((await buffer(stream)).toString()).toBe(BOOK_BYTES)
    expect(expectedSize).toBe(BOOK_BYTES.length)
    expect(receiveRequest.mock.calls).toEqual([["GET"], ["PROPFIND"]])
  })

  it("fails a proxied book as server unreachable, and stops the metadata read, when the server drops a download that states no length while the metadata is read", async () => {
    const metadataReads = new EventEmitter()
    const metadataRequested = once(metadataReads, "read")
    const { host } = await startServer(
      function dropDownloadOnMetadataRead(request, response) {
        if (request.method !== "GET") {
          metadataReads.emit("read", response)

          return
        }

        response.writeHead(200, { "content-type": "application/epub+zip" })
        response.write("epub")
        void once(metadataReads, "read").then(function dropDownload() {
          response.destroy()
        })
      },
    )
    setPrivateNetworkAllowedHosts([host])

    await expect(
      readSourceErrorCode("webdav", streamProxiedBookFrom(host)),
    ).resolves.toBe(ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE)
    const [metadataResponse] = await metadataRequested
    await once(metadataResponse, "close")
  })

  it.each([basicAuth, digestAuth])(
    "refuses a sync when a server that only accepts $scheme auth refuses the password",
    async (serverAuth) => {
      const host = await startBooksServer(serverAuth)
      setPrivateNetworkAllowedHosts([host])

      await expect(
        syncBooksFrom(host, { password: wrongPassword }),
      ).rejects.toSatisfy(isRefused)
    },
  )

  it.each([basicAuth, digestAuth])(
    "refuses a metadata read when a server that only accepts $scheme auth refuses the password",
    async (serverAuth) => {
      const host = await startBooksServer(serverAuth)
      setPrivateNetworkAllowedHosts([host])

      await expect(
        readBookMetadataFrom(host, { password: wrongPassword }),
      ).rejects.toSatisfy(isRefused)
    },
  )

  it.each([basicAuth, digestAuth])(
    "refuses a download when a server that only accepts $scheme auth refuses the password, instead of passing on its error page",
    async (serverAuth) => {
      const host = await startBooksServer(serverAuth)
      setPrivateNetworkAllowedHosts([host])

      await expect(
        downloadBookFrom(host, { password: wrongPassword }),
      ).rejects.toSatisfy(isRefused)
    },
  )

  it("refuses a server on a private network the instance does not allow", async () => {
    const host = await startBooksServer(basicAuth)

    await expect(syncBooksFrom(host)).rejects.toSatisfy(isNonPublicAddressError)
  })

  it("fails a sync as server unreachable when the server redirects with no end", async () => {
    const { host } = await startServer(redirectToItself)
    setPrivateNetworkAllowedHosts([host])

    await expect(
      readSourceErrorCode("webdav", syncBooksFrom(host)),
    ).resolves.toBe(ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE)
  })

  it("fails a sync as server unreachable when the server answers a page that is not WebDAV", async () => {
    const { host } = await startServer(answerSignInPage)
    setPrivateNetworkAllowedHosts([host])

    await expect(
      readSourceErrorCode("webdav", syncBooksFrom(host)),
    ).resolves.toBe(ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE)
  })

  it("fails a listing as timed out once its deadline passes", async () => {
    const { host } = await startServer(neverAnswer)
    setPrivateNetworkAllowedHosts([host])

    const listing = listWebdavDirectory({
      url: `http://${host}`,
      username,
      password,
      path: "/",
      signal: AbortSignal.timeout(50),
    })

    await expect(readSourceErrorCode("webdav", listing)).resolves.toBe(
      ObokuErrorCode.ERROR_DATASOURCE_TIMEOUT,
    )
  })
})
