import { once } from "node:events"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import type { LinkDocTypeForSource } from "@oboku/shared"
import type createNano from "nano"
import { toAnsweredStatus } from "../../http/remoteRequestError.js"
import { setPrivateNetworkAllowedHosts } from "../../http/userAddressAgents.js"
import { buildMultiStatusXml } from "../../webdav/webdav.xml.js"
import type { SynchronizeAbleItem } from "../plugins/types.js"
import { findMovedWebdavLinks } from "./findMovedWebdavLinks.js"
import { createWebdavClient } from "./client.js"

const MODIFIED_AT = "2026-01-01T10:00:00.000Z"
const DUNE_SIZE = 1024

type FileFacts = { fileSize: number; fileModifiedAt: string }

const DUNE_FACTS: FileFacts = {
  fileSize: DUNE_SIZE,
  fileModifiedAt: MODIFIED_AT,
}

const toBookFile = (
  filePath: string,
  facts: FileFacts = DUNE_FACTS,
): SynchronizeAbleItem<"webdav"> => ({
  type: "file",
  name: filePath.slice(filePath.lastIndexOf("/") + 1),
  modifiedAt: facts.fileModifiedAt,
  linkData: { connectorId: "connector", filePath, ...facts },
})

const toLink = (
  id: string,
  filePath: string,
  facts: FileFacts | null = DUNE_FACTS,
): LinkDocTypeForSource<"webdav"> => ({
  _id: id,
  _rev: "1-link",
  rxdbMeta: { lwt: 0 },
  rx_model: "link",
  type: "webdav",
  book: `book-of-${id}`,
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: null,
  data: { connectorId: "connector", filePath, ...facts },
})

const createUserDb = (links: ReadonlyArray<LinkDocTypeForSource<"webdav">>) => {
  const db = {
    find: vi.fn(async function findLinks() {
      return { docs: links, bookmark: "nil" }
    }),
    fetchRevs: async function fetchBookRevisions({ keys }: { keys: string[] }) {
      return {
        offset: 0,
        total_rows: keys.length,
        rows: keys.map((key) => ({ id: key, key, value: { rev: "1-a" } })),
      }
    },
  }

  // Partial fake: the step only reads links and the states of their books.
  return db as unknown as createNano.DocumentScope<unknown> & typeof db
}

const isPortAddress = (
  address: string | AddressInfo | null,
): address is AddressInfo => typeof address === "object" && address !== null

/**
 * A WebDAV server holding a book at each path of `existingPaths`, or
 * answering `failureStatus` to every request when set.
 */
async function startServer({
  existingPaths = [],
  failureStatus,
}: {
  existingPaths?: ReadonlyArray<string>
  failureStatus?: number
} = {}) {
  const requestedPaths: string[] = []
  const server = createServer(function answerStat(request, response) {
    const path = decodeURIComponent(request.url ?? "")
    requestedPaths.push(path)

    if (failureStatus !== undefined) {
      response.writeHead(failureStatus)
      response.end()

      return
    }

    if (!existingPaths.includes(path)) {
      response.writeHead(404)
      response.end()

      return
    }

    response.writeHead(207, {
      "content-type": "application/xml; charset=utf-8",
    })
    response.end(
      buildMultiStatusXml([
        {
          href: path,
          displayName: path.slice(path.lastIndexOf("/") + 1),
          isDirectory: false,
          size: DUNE_SIZE,
          lastModified: new Date(MODIFIED_AT),
          mimeType: "application/epub+zip",
          etag: null,
        },
      ]),
    )
  }).listen(0, "127.0.0.1")

  onTestFinished(async function closeServer() {
    server.close()
    await once(server, "close")
  })
  await once(server, "listening")

  const address = server.address()

  if (!isPortAddress(address)) throw new Error("Not listening on a port")

  const host = `127.0.0.1:${address.port}`
  setPrivateNetworkAllowedHosts([host])
  onTestFinished(function forgetAllowedHosts() {
    setPrivateNetworkAllowedHosts([])
  })

  return {
    requestedPaths,
    client: createWebdavClient({
      url: `http://${host}`,
      username: "reader",
      password: "webdav-password-1234",
    }),
  }
}

/** By default, the library sync covers `/archive`, where the files moved to. */
const findMoved = ({
  client,
  links,
  files,
  coveredPaths = ["/archive"],
  db = createUserDb(links),
}: {
  client: ReturnType<typeof createWebdavClient>
  links: ReadonlyArray<LinkDocTypeForSource<"webdav">>
  files: ReadonlyArray<SynchronizeAbleItem<"webdav">>
  coveredPaths?: ReadonlyArray<string>
  db?: ReturnType<typeof createUserDb>
}) =>
  findMovedWebdavLinks({
    files,
    bookFiles: files,
    connectorId: "connector",
    coveredPaths,
    client,
    db,
  })

describe("findMovedWebdavLinks", () => {
  it("finds the book file of a file moved and renamed on the server, by its size, date and extension", async () => {
    const { client, requestedPaths } = await startServer()
    const link = toLink("dune", "/books/Dune.epub")
    const movedFile = toBookFile("/archive/Dune (1965).EPUB")
    const db = createUserDb([link])

    const movedLinks = await findMoved({
      client,
      links: [link],
      files: [movedFile],
      db,
    })

    expect(movedLinks).toEqual([{ link, linkData: movedFile.linkData }])
    expect(requestedPaths).toEqual(["/books/Dune.epub"])
    expect(db.find).toHaveBeenCalledWith(
      expect.objectContaining({
        selector: {
          rx_model: "link",
          type: "webdav",
          data: { connectorId: "connector" },
        },
      }),
    )
  })

  it("asks the server nothing about a book file in a folder of the library sync, which the listing covers whole", async () => {
    const { client, requestedPaths } = await startServer()
    const link = toLink("dune", "/books/Dune.epub")
    const movedFile = toBookFile("/books/archive/Dune.epub")

    const movedLinks = await findMoved({
      client,
      links: [link],
      files: [movedFile],
      coveredPaths: ["/books"],
    })

    expect(movedLinks).toEqual([{ link, linkData: movedFile.linkData }])
    expect(requestedPaths).toEqual([])
  })

  it("asks the server about a book file in a folder whose name only starts like a folder of the library sync", async () => {
    const { client, requestedPaths } = await startServer({
      existingPaths: ["/books-old/Dune.epub"],
    })

    const movedLinks = await findMoved({
      client,
      links: [toLink("dune", "/books-old/Dune.epub")],
      files: [toBookFile("/books/Dune.epub")],
      coveredPaths: ["/books"],
    })

    expect(movedLinks).toEqual([])
    expect(requestedPaths).toEqual(["/books-old/Dune.epub"])
  })

  it("asks the server about a book file whose path differs from a listed one by case only, and keeps it when the server still has it", async () => {
    const { client, requestedPaths } = await startServer({
      existingPaths: ["/books/Dune.epub"],
    })

    const movedLinks = await findMoved({
      client,
      links: [toLink("dune", "/books/Dune.epub")],
      files: [toBookFile("/Books/Dune.epub")],
      coveredPaths: ["/Books"],
    })

    expect(movedLinks).toEqual([])
    expect(requestedPaths).toEqual(["/books/Dune.epub"])
  })

  it.each([
    {
      case: "the new file has another extension",
      file: toBookFile("/archive/Dune.pdf"),
      link: toLink("dune", "/books/Dune.epub"),
    },
    {
      case: "the new file has another size",
      file: toBookFile("/archive/Dune.epub", {
        ...DUNE_FACTS,
        fileSize: DUNE_SIZE + 1,
      }),
      link: toLink("dune", "/books/Dune.epub"),
    },
    {
      case: "the new file has another date",
      file: toBookFile("/archive/Dune.epub", {
        ...DUNE_FACTS,
        fileModifiedAt: "2026-01-01T10:00:01.000Z",
      }),
      link: toLink("dune", "/books/Dune.epub"),
    },
    {
      case: "the book file has no size and date yet",
      file: toBookFile("/archive/Dune.epub"),
      link: toLink("dune", "/books/Dune.epub", null),
    },
  ])(
    "finds none when $case, asking the server nothing",
    async ({ file, link }) => {
      const { client, requestedPaths } = await startServer()

      const movedLinks = await findMoved({
        client,
        links: [link],
        files: [file],
      })

      expect(movedLinks).toEqual([])
      expect(requestedPaths).toEqual([])
    },
  )

  it("finds none when the server still has the old path, outside the listing", async () => {
    const { client } = await startServer({
      existingPaths: ["/books/Dune.epub"],
    })

    const movedLinks = await findMoved({
      client,
      links: [toLink("dune", "/books/Dune.epub")],
      files: [toBookFile("/archive/Dune.epub")],
    })

    expect(movedLinks).toEqual([])
  })

  it("fails when the server fails for another reason than a missing file", async () => {
    const { client } = await startServer({ failureStatus: 500 })

    const error = await findMoved({
      client,
      links: [toLink("dune", "/books/Dune.epub")],
      files: [toBookFile("/archive/Dune.epub")],
    }).catch((error: unknown) => error)

    expect(toAnsweredStatus(error)).toBe(500)
  })
})
