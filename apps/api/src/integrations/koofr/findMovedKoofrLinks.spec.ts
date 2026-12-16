import type { LinkDocTypeForSource } from "@oboku/shared"
import type createNano from "nano"
import type { Mock } from "vitest"
import { toAnsweredStatus } from "../../http/remoteRequestError.js"
import { CONNECTOR_READ_DEADLINE_MS } from "../plugins/connectorHelpers.js"
import type { SynchronizeAbleItem } from "../plugins/types.js"
import { findMovedKoofrLinks } from "./findMovedKoofrLinks.js"

const MOUNT_ID = "4c1b5a3e-0000-4000-8000-000000000001"
const DUNE_MD5 = "f4bb0f5be83d1578c4e27c66a82facdb"
const credentials = {
  username: "reader@koofr.example",
  password: "koofr-app-password",
}

const toBookFile = (filePath: string): SynchronizeAbleItem<"koofr"> => ({
  type: "file",
  name: filePath.slice(filePath.lastIndexOf("/") + 1),
  modifiedAt: "2026-11-01T10:00:00.000Z",
  linkData: {
    connectorId: "connector",
    mountId: MOUNT_ID,
    filePath,
    hash: DUNE_MD5,
  },
})

const toLink = (
  id: string,
  filePath: string,
): LinkDocTypeForSource<"koofr"> => ({
  _id: id,
  _rev: "1-link",
  rxdbMeta: { lwt: 0 },
  rx_model: "link",
  type: "koofr",
  book: `book-of-${id}`,
  createdAt: "2026-10-01T10:00:00.000Z",
  modifiedAt: null,
  data: {
    connectorId: "connector",
    mountId: MOUNT_ID,
    filePath,
    hash: DUNE_MD5,
  },
})

/** The user's database, holding `links`, whose books are live unless deleted. */
const createUserDb = ({
  links,
  deletedBookIds = [],
}: {
  links: ReadonlyArray<LinkDocTypeForSource<"koofr">>
  deletedBookIds?: ReadonlyArray<string>
}) => {
  const db = {
    find: vi.fn(async function findLinks() {
      return { docs: links, bookmark: "nil" }
    }),
    fetchRevs: vi.fn(async function fetchBookRevisions({
      keys,
    }: {
      keys: string[]
    }) {
      return {
        offset: 0,
        total_rows: keys.length,
        rows: keys.map(function toRevisionRow(key) {
          return deletedBookIds.includes(key)
            ? { id: key, key, value: { rev: "2-b", deleted: true } }
            : { id: key, key, value: { rev: "1-a" } }
        }),
      }
    }),
  }

  // Partial fake: the step only reads links and the states of their books.
  return db as unknown as createNano.DocumentScope<unknown> & typeof db
}

/**
 * An answer that sends one byte and then nothing more. Its body fails with the
 * reason of `signal` when it aborts, as the body of a fetch answer does.
 */
const toUnendingAnswer = (signal: RequestInit["signal"]) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("{"))
        signal?.addEventListener("abort", function errorBodyOnAbort() {
          controller.error(signal.reason)
        })
      },
    }),
  )

describe("findMovedKoofrLinks", () => {
  const originalFetch = global.fetch
  let fetchMock: Mock<typeof fetch>

  /** Koofr's `files/info`: the file at each path of `existingPaths`, none elsewhere. */
  const serveKoofrInfo = (existingPaths: ReadonlyArray<string>) =>
    fetchMock.mockImplementation(async function answerInfo(input) {
      const path = new URL(String(input)).searchParams.get("path") ?? ""

      return existingPaths.includes(path)
        ? Response.json({
            name: path.slice(path.lastIndexOf("/") + 1),
            type: "file",
            modified: 0,
            size: 1,
            contentType: "application/epub+zip",
            hash: DUNE_MD5,
          })
        : Response.json(
            { error: { code: "NotFound", message: "File not found" } },
            { status: 404 },
          )
    })

  beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>()
    global.fetch = fetchMock
  })

  afterEach(() => {
    global.fetch = originalFetch
    vi.restoreAllMocks()
  })

  it("finds the book file of a file moved and renamed since the last sync, once Koofr no longer finds its old path", async () => {
    const link = toLink("dune", "/Books/Dune.epub")
    const movedFile = toBookFile("/Archive/Dune (1965).epub")
    const db = createUserDb({ links: [link] })
    serveKoofrInfo([])

    const movedLinks = await findMovedKoofrLinks({
      files: [movedFile],
      bookFiles: [movedFile],
      connectorId: "connector",
      credentials,
      db,
    })

    expect(movedLinks).toEqual([{ link, linkData: movedFile.linkData }])
    expect(db.find).toHaveBeenCalledWith(
      expect.objectContaining({
        selector: {
          rx_model: "link",
          type: "koofr",
          data: { connectorId: "connector" },
        },
      }),
    )
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([
      `https://app.koofr.net/api/v2.1/mounts/${MOUNT_ID}/files/info?path=%2FBooks%2FDune.epub`,
    ])
  })

  it("finds the book file of a file renamed by case only, without asking Koofr", async () => {
    const link = toLink("dune", "/Books/dune.epub")
    const renamedFile = toBookFile("/Books/Dune.epub")

    const movedLinks = await findMovedKoofrLinks({
      files: [renamedFile],
      bookFiles: [renamedFile],
      connectorId: "connector",
      credentials,
      db: createUserDb({ links: [link] }),
    })

    expect(movedLinks).toEqual([{ link, linkData: renamedFile.linkData }])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("finds none when Koofr still finds the old path, outside the listing", async () => {
    const bookFiles = [toBookFile("/Archive/Dune.epub")]
    serveKoofrInfo(["/Books/Dune.epub"])

    const movedLinks = await findMovedKoofrLinks({
      files: bookFiles,
      bookFiles,
      connectorId: "connector",
      credentials,
      db: createUserDb({ links: [toLink("dune", "/Books/Dune.epub")] }),
    })

    expect(movedLinks).toEqual([])
  })

  it("finds the book file of a file whose place the account no longer has", async () => {
    const link = toLink("dune", "/Books/Dune.epub")
    const copiedFile = toBookFile("/Archive/Dune.epub")
    fetchMock.mockResolvedValue(
      Response.json(
        { error: { code: "Unauthorized", message: "Unauthorized" } },
        { status: 403 },
      ),
    )

    const movedLinks = await findMovedKoofrLinks({
      files: [copiedFile],
      bookFiles: [copiedFile],
      connectorId: "connector",
      credentials,
      db: createUserDb({ links: [link] }),
    })

    expect(movedLinks).toEqual([{ link, linkData: copiedFile.linkData }])
  })

  it("fails when Koofr fails for another reason than a missing file", async () => {
    const movedFile = toBookFile("/Archive/Dune.epub")
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }))

    const error = await findMovedKoofrLinks({
      files: [movedFile],
      bookFiles: [movedFile],
      connectorId: "connector",
      credentials,
      db: createUserDb({ links: [toLink("dune", "/Books/Dune.epub")] }),
    }).catch((error: unknown) => error)

    expect(toAnsweredStatus(error)).toBe(503)
  })

  it("fails as timed out when Koofr's answer about the old path is still unfinished at the request deadline", async () => {
    const deadline = new AbortController()
    const timeout = new DOMException("The request timed out", "TimeoutError")
    const movedFile = toBookFile("/Archive/Dune.epub")
    const createDeadline = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(deadline.signal)
    fetchMock.mockImplementation(async function answerWithoutEnd(_input, init) {
      return toUnendingAnswer(init?.signal)
    })

    const movedLinks = findMovedKoofrLinks({
      files: [movedFile],
      bookFiles: [movedFile],
      connectorId: "connector",
      credentials,
      db: createUserDb({ links: [toLink("dune", "/Books/Dune.epub")] }),
    })
    await vi.waitFor(function expectInfoRequestSent() {
      expect(fetchMock).toHaveBeenCalledOnce()
    })
    deadline.abort(timeout)

    expect(createDeadline).toHaveBeenCalledWith(CONNECTOR_READ_DEADLINE_MS)
    await expect(movedLinks).rejects.toMatchObject({
      kind: "timed-out",
      cause: timeout,
    })
  })
})
