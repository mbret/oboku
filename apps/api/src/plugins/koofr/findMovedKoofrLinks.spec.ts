import type { LinkDocTypeForSource } from "@oboku/shared"
import type createNano from "nano"
import type { Mock } from "vitest"
import { toAnsweredStatus } from "../../http/answeredStatus.js"
import type { SynchronizeAbleItem } from "../types.js"
import { findMovedKoofrLinks } from "./findMovedKoofrLinks.js"

const MOUNT_ID = "4c1b5a3e-0000-4000-8000-000000000001"
const DUNE_MD5 = "f4bb0f5be83d1578c4e27c66a82facdb"
const credentials = {
  username: "reader@koofr.example",
  password: "koofr-app-password",
}

/** `hash` null: a file Koofr gives no MD5. */
const toBookFile = (
  filePath: string,
  hash: string | null = DUNE_MD5,
): SynchronizeAbleItem<"koofr"> => ({
  type: "file",
  name: filePath.slice(filePath.lastIndexOf("/") + 1),
  modifiedAt: "2026-11-01T10:00:00.000Z",
  linkData: {
    connectorId: "connector",
    mountId: MOUNT_ID,
    filePath,
    ...(hash !== null && { hash }),
  },
})

/** `hash` null: a book file no sync gave an MD5 yet. */
const toLink = (
  id: string,
  filePath: string,
  hash: string | null = DUNE_MD5,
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
    ...(hash !== null && { hash }),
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

  it.each([
    {
      case: "two new files share the MD5",
      links: [toLink("dune", "/Books/Dune.epub")],
      bookFiles: [toBookFile("/A/Dune.epub"), toBookFile("/B/Dune.epub")],
      existingPaths: [],
    },
    {
      case: "two gone book files share the MD5",
      links: [
        toLink("dune", "/Books/Dune.epub"),
        toLink("dune-copy", "/Books/Dune copy.epub"),
      ],
      bookFiles: [toBookFile("/Archive/Dune.epub")],
      existingPaths: [],
    },
    {
      case: "Koofr still finds the old path, outside the listing",
      links: [toLink("dune", "/Books/Dune.epub")],
      bookFiles: [toBookFile("/Archive/Dune.epub")],
      existingPaths: ["/Books/Dune.epub"],
    },
    {
      case: "the book file has no MD5 yet",
      links: [toLink("dune", "/Books/Dune.epub", null)],
      bookFiles: [toBookFile("/Archive/Dune.epub")],
      existingPaths: [],
    },
    {
      case: "the new file already has its own book file",
      links: [
        toLink("dune", "/Books/Dune.epub"),
        toLink("archived-dune", "/Archive/Dune.epub"),
      ],
      bookFiles: [toBookFile("/Archive/Dune.epub")],
      existingPaths: [],
    },
  ])("finds none when $case", async ({ links, bookFiles, existingPaths }) => {
    serveKoofrInfo(existingPaths)

    const movedLinks = await findMovedKoofrLinks({
      files: bookFiles,
      bookFiles,
      connectorId: "connector",
      credentials,
      db: createUserDb({ links }),
    })

    expect(movedLinks).toEqual([])
  })

  it("finds none for a copy whose original is still listed, without asking Koofr", async () => {
    const original = toBookFile("/Books/Dune.epub")
    const copy = toBookFile("/Books/Dune copy.epub")

    const movedLinks = await findMovedKoofrLinks({
      files: [original, copy],
      bookFiles: [original, copy],
      connectorId: "connector",
      credentials,
      db: createUserDb({ links: [toLink("dune", "/Books/Dune.epub")] }),
    })

    expect(movedLinks).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("finds none for a file that the sync does not make a book of", async () => {
    const ignoredFile = toBookFile("/Drafts/Dune.epub")
    serveKoofrInfo([])

    const movedLinks = await findMovedKoofrLinks({
      files: [ignoredFile],
      bookFiles: [],
      connectorId: "connector",
      credentials,
      db: createUserDb({ links: [toLink("dune", "/Books/Dune.epub")] }),
    })

    expect(movedLinks).toEqual([])
  })

  it("finds none for the book file of a deleted book", async () => {
    const movedFile = toBookFile("/Archive/Dune.epub")
    serveKoofrInfo([])

    const movedLinks = await findMovedKoofrLinks({
      files: [movedFile],
      bookFiles: [movedFile],
      connectorId: "connector",
      credentials,
      db: createUserDb({
        links: [toLink("dune", "/Books/Dune.epub")],
        deletedBookIds: ["book-of-dune"],
      }),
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
})
