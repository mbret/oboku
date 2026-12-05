import type { LinkDataForSource, SourceType } from "@oboku/shared"
import { describe, expect, it, vi } from "vitest"
import { getPlugin } from "../../plugins/plugins.js"
import type { SyncContext, SyncItemIdentity } from "../../plugins/types.js"
import { readCandidates, type SyncCandidates } from "./candidates.js"

type StoredDocument = { _id: string; _rev: string; rx_model: string }

const createUserDb = ({
  links = [],
  collections = [],
  deletedIds = [],
  missingIds = [],
}: {
  links?: StoredDocument[]
  collections?: StoredDocument[]
  deletedIds?: string[]
  missingIds?: string[]
}) => ({
  find: vi.fn(async function findDocumentsOfModel({
    selector,
  }: {
    selector: { rx_model: string }
  }) {
    const docs = selector.rx_model === "link" ? links : collections

    return { docs: structuredClone(docs) }
  }),
  fetchRevs: vi.fn(async function fetchRevisions({ keys }: { keys: string[] }) {
    return {
      offset: 0,
      total_rows: keys.length,
      rows: keys.map(function toRevisionRow(key) {
        const isMissing = missingIds.includes(key)
        const isDeleted = deletedIds.includes(key)

        if (isMissing) return { key, error: "not_found" }

        return { id: key, key, value: { rev: "1-a", deleted: isDeleted } }
      }),
    }
  }),
})

const linkOf = (_id: string, type: SourceType, data: object) => ({
  _id,
  _rev: "1-a",
  rx_model: "link",
  type,
  data,
  book: `book-of-${_id}`,
})

const collectionOf = (_id: string, linkType: SourceType, linkData: object) => ({
  _id,
  _rev: "1-a",
  rx_model: "obokucollection",
  linkType,
  linkData,
  books: [],
})

const webdavIdentity = (
  data: object,
  isUsingSameSourceCredentials = true,
): SyncItemIdentity => ({
  type: "webdav",
  data,
  isUsingSameSourceCredentials,
})

const findLinkId = async (
  candidates: SyncCandidates,
  identity: SyncItemIdentity | undefined,
) => (await candidates.findLink(identity))?.link._id

const findCollectionId = async (
  candidates: SyncCandidates,
  identity: SyncItemIdentity | undefined,
) => {
  const [match] = await candidates.findCollections([identity])

  return match?.collection._id
}

describe("readCandidates", () => {
  it("finds a book file whose data holds every identity field, with other fields too", async () => {
    const candidates = await readCandidates({
      db: createUserDb({
        links: [
          linkOf("link-dune", "webdav", {
            connectorId: "connector",
            filePath: "/dune.epub",
            etag: "etag-of-last-sync",
          }),
        ],
      }),
      sourceType: "webdav",
    })

    await expect(
      findLinkId(
        candidates,
        webdavIdentity({ connectorId: "connector", filePath: "/dune.epub" }),
      ),
    ).resolves.toBe("link-dune")
  })

  it("finds no book file that lacks an identity field, holds another value for it, or is of another source", async () => {
    const candidates = await readCandidates({
      db: createUserDb({
        links: [
          linkOf("link-without-connector", "webdav", {
            filePath: "/dune.epub",
          }),
          linkOf("link-of-other-file", "webdav", {
            connectorId: "connector",
            filePath: "/emma.epub",
          }),
          linkOf("link-of-number", "webdav", {
            connectorId: "connector",
            filePath: 1,
          }),
          linkOf("link-of-server", "server", {
            connectorId: "connector",
            filePath: "/dune.epub",
          }),
        ],
      }),
      sourceType: "webdav",
    })

    await expect(
      findLinkId(
        candidates,
        webdavIdentity({ connectorId: "connector", filePath: "/dune.epub" }),
      ),
    ).resolves.toBeUndefined()
    await expect(
      findLinkId(
        candidates,
        webdavIdentity({ connectorId: "connector", filePath: "1" }),
      ),
    ).resolves.toBeUndefined()
  })

  it("ignores an identity field whose value is undefined", async () => {
    const candidates = await readCandidates({
      db: createUserDb({
        links: [
          linkOf("link-dune", "webdav", {
            connectorId: "connector",
            filePath: "/dune.epub",
          }),
        ],
      }),
      sourceType: "webdav",
    })

    await expect(
      findLinkId(
        candidates,
        webdavIdentity({
          connectorId: "connector",
          filePath: "/dune.epub",
          etag: undefined,
        }),
      ),
    ).resolves.toBe("link-dune")
  })

  it("finds only a book file with empty data for an identity with no field", async () => {
    const candidates = await readCandidates({
      db: createUserDb({
        links: [
          linkOf("link-dune", "file", { filename: "dune.epub" }),
          linkOf("link-empty", "file", {}),
        ],
      }),
      sourceType: "file",
    })

    await expect(
      findLinkId(candidates, {
        type: "file",
        data: { filename: undefined },
        isUsingSameSourceCredentials: true,
      }),
    ).resolves.toBe("link-empty")
  })

  it("matches the composed and decomposed forms of a name, as CouchDB's collation does", async () => {
    const candidates = await readCandidates({
      db: createUserDb({
        links: [
          linkOf("link-cafe", "webdav", {
            connectorId: "connector",
            filePath: "/Cafe\u0301.epub",
          }),
        ],
      }),
      sourceType: "webdav",
    })

    await expect(
      findLinkId(
        candidates,
        webdavIdentity({
          connectorId: "connector",
          filePath: "/Caf\u00e9.epub",
        }),
      ),
    ).resolves.toBe("link-cafe")
  })

  it("finds the first book file of an identity by id, with the credentials flag of the identity", async () => {
    const data = { connectorId: "connector", filePath: "/dune.epub" }
    const candidates = await readCandidates({
      db: createUserDb({
        links: [
          linkOf("link-c", "webdav", data),
          linkOf("link-a", "webdav", data),
          linkOf("link-b", "webdav", data),
        ],
      }),
      sourceType: "webdav",
    })

    await expect(
      candidates.findLink(webdavIdentity(data, false)),
    ).resolves.toEqual({
      link: expect.objectContaining({ _id: "link-a" }),
      isUsingSameSourceCredentials: false,
    })
  })

  it("finds the live book file of a live book, when a device deleted another book file or its book since the read", async () => {
    const data = { connectorId: "connector", filePath: "/dune.epub" }
    const candidates = await readCandidates({
      db: createUserDb({
        links: [
          linkOf("link-a", "webdav", data),
          linkOf("link-b", "webdav", data),
          linkOf("link-c", "webdav", data),
        ],
        deletedIds: ["link-a", "book-of-link-b"],
      }),
      sourceType: "webdav",
    })

    await expect(findLinkId(candidates, webdavIdentity(data))).resolves.toBe(
      "link-c",
    )
  })

  it("finds the book file a run created or changed, under its new identity only", async () => {
    const dune = { connectorId: "connector", filePath: "/dune.epub" }
    const emma = { connectorId: "connector", filePath: "/emma.epub" }
    const candidates = await readCandidates({
      db: createUserDb({ links: [linkOf("link-dune", "webdav", dune)] }),
      sourceType: "webdav",
    })
    await candidates.findLink(webdavIdentity(dune))

    candidates.setLink({
      _id: "link-dune",
      type: "webdav",
      book: "book-dune",
      data: emma,
    })
    candidates.setLink({
      _id: "link-new",
      type: "webdav",
      book: "book-new",
      data: dune,
    })

    await expect(findLinkId(candidates, webdavIdentity(dune))).resolves.toBe(
      "link-new",
    )
    await expect(findLinkId(candidates, webdavIdentity(emma))).resolves.toBe(
      "link-dune",
    )
  })

  it("finds a collection by its link type and link data", async () => {
    const series = { connectorId: "connector", filePath: "/series" }
    const candidates = await readCandidates({
      db: createUserDb({
        collections: [
          collectionOf("collection-of-server", "server", series),
          collectionOf("collection-series", "webdav", series),
        ],
      }),
      sourceType: "webdav",
    })

    await expect(
      findCollectionId(candidates, webdavIdentity(series)),
    ).resolves.toBe("collection-series")
  })

  it("finds the live collection of each identity that has one, with one request", async () => {
    const series = { connectorId: "connector", filePath: "/series" }
    const saga = { connectorId: "connector", filePath: "/saga" }
    const poems = { connectorId: "connector", filePath: "/poems" }
    const notes = { connectorId: "connector", filePath: "/notes" }
    const db = createUserDb({
      collections: [
        collectionOf("collection-notes", "webdav", notes),
        collectionOf("collection-poems", "webdav", poems),
        collectionOf("collection-saga", "webdav", saga),
        collectionOf("collection-series-a", "webdav", series),
        collectionOf("collection-series-b", "webdav", series),
      ],
      deletedIds: ["collection-series-a", "collection-poems"],
      missingIds: ["collection-notes"],
    })
    const candidates = await readCandidates({ db, sourceType: "webdav" })

    const matches = await candidates.findCollections([
      webdavIdentity(series, false),
      webdavIdentity(poems),
      undefined,
      webdavIdentity(notes),
      webdavIdentity(saga),
    ])

    expect(matches).toEqual([
      {
        collection: expect.objectContaining({ _id: "collection-series-b" }),
        isUsingSameSourceCredentials: false,
      },
      {
        collection: expect.objectContaining({ _id: "collection-saga" }),
        isUsingSameSourceCredentials: true,
      },
    ])
    expect(db.fetchRevs).toHaveBeenCalledOnce()
  })

  it("finds nothing for an item without an identity", async () => {
    const candidates = await readCandidates({
      db: createUserDb({
        links: [linkOf("link-dune", "webdav", { filePath: "/dune.epub" })],
      }),
      sourceType: "webdav",
    })

    await expect(candidates.findLink(undefined)).resolves.toBeUndefined()
    await expect(candidates.findCollections([undefined])).resolves.toEqual([])
  })
})

type SourceCase<T extends SourceType> = {
  type: T
  reported: LinkDataForSource<T>
  stored: LinkDataForSource<T>
  storedOfOtherItem: LinkDataForSource<T>
}

const sourceCase = <T extends SourceType>(sourceCase: SourceCase<T>) =>
  sourceCase

const fileCases = [
  sourceCase({
    type: "DRIVE",
    reported: { fileId: "dune" },
    stored: { fileId: "dune" },
    storedOfOtherItem: { fileId: "emma" },
  }),
  sourceCase({
    type: "dropbox",
    reported: { fileId: "dune" },
    stored: { fileId: "dune" },
    storedOfOtherItem: { fileId: "emma" },
  }),
  sourceCase({
    type: "one-drive",
    reported: { driveId: "drive", fileId: "dune" },
    stored: { driveId: "drive", fileId: "dune" },
    storedOfOtherItem: { driveId: "other-drive", fileId: "dune" },
  }),
  sourceCase({
    type: "file",
    reported: { filename: "dune.epub" },
    stored: { filename: "dune.epub" },
    storedOfOtherItem: { filename: "emma.epub" },
  }),
  sourceCase({
    type: "URI",
    reported: {
      url: "https://example.com/dune.epub",
      proxyThroughServer: true,
    },
    stored: { url: "https://example.com/dune.epub" },
    storedOfOtherItem: { url: "https://example.com/emma.epub" },
  }),
  sourceCase({
    type: "webdav",
    reported: { connectorId: "connector", filePath: "/dune.epub", etag: "2" },
    stored: { connectorId: "connector", filePath: "/dune.epub", etag: "1" },
    storedOfOtherItem: {
      connectorId: "other-connector",
      filePath: "/dune.epub",
    },
  }),
  sourceCase({
    type: "koofr",
    reported: {
      connectorId: "connector",
      mountId: "mount",
      filePath: "/dune.epub",
      hash: "2",
    },
    stored: {
      connectorId: "connector",
      mountId: "mount",
      filePath: "/dune.epub",
      hash: "1",
    },
    storedOfOtherItem: {
      connectorId: "connector",
      mountId: "other-mount",
      filePath: "/dune.epub",
    },
  }),
  sourceCase({
    type: "server",
    reported: { connectorId: "connector", filePath: "/dune.epub", etag: "2" },
    stored: { connectorId: "connector", filePath: "/dune.epub", etag: "1" },
    storedOfOtherItem: { connectorId: "connector", filePath: "/emma.epub" },
  }),
  sourceCase({
    type: "synology-drive",
    reported: { connectorId: "connector", fileId: "882" },
    stored: { connectorId: "connector", fileId: "882" },
    storedOfOtherItem: { connectorId: "connector", fileId: "883" },
  }),
  sourceCase({
    type: "opds",
    reported: {
      connectorId: "connector",
      entryId: "urn:book:1",
      title: "Dune, new edition",
      acquisition: {
        href: "https://catalog.example.com/2.epub",
        type: "application/epub+zip",
      },
    },
    stored: {
      connectorId: "connector",
      entryId: "urn:book:1",
      title: "Dune",
      acquisition: {
        href: "https://catalog.example.com/1.epub",
        type: "application/epub+zip",
      },
    },
    storedOfOtherItem: {
      connectorId: "connector",
      entryId: "urn:book:2",
      title: "Emma",
      acquisition: {
        href: "https://catalog.example.com/3.epub",
        type: "application/epub+zip",
      },
    },
  }),
]

const folderOfOpdsCase = sourceCase({
  type: "opds",
  reported: {
    connectorId: "connector",
    feedUrl: "https://catalog.example.com/series/1",
    title: "Series 1",
  },
  stored: {
    connectorId: "connector",
    feedUrl: "https://catalog.example.com/series/1",
    title: "Series",
  },
  storedOfOtherItem: {
    connectorId: "connector",
    feedUrl: "https://catalog.example.com/series/2",
    title: "Series 2",
  },
})

const toSyncContext = (connectorId: string) =>
  // A source's identity reads only the connector of its library sync.
  ({
    librarySync: { data_v2: { connectorId } },
  }) as unknown as SyncContext

const readCandidatesOfSource = async (
  { type, stored, storedOfOtherItem }: SourceCase<SourceType>,
  { connectorId = "connector" }: { connectorId?: string } = {},
) => {
  const plugin = getPlugin(type)

  if (!plugin) throw new Error(`No source plugin for ${type}`)

  const candidates = await readCandidates({
    db: createUserDb({
      links: [
        linkOf("link-same", type, stored),
        linkOf("link-other", type, storedOfOtherItem),
      ],
      collections: [
        collectionOf("collection-same", type, stored),
        collectionOf("collection-other", type, storedOfOtherItem),
      ],
    }),
    sourceType: type,
  })

  return { plugin, candidates, ctx: toSyncContext(connectorId) }
}

const itemNamedDune = { name: "Dune", modifiedAt: "2026-11-01T10:00:00.000Z" }

const findLinkOfSource = async (
  sourceCase: SourceCase<SourceType>,
  options?: { connectorId?: string },
) => {
  const { plugin, candidates, ctx } = await readCandidatesOfSource(
    sourceCase,
    options,
  )
  const file = { ...itemNamedDune, type: "file" as const }

  return candidates.findLink(
    plugin.toLinkIdentity({ ...file, linkData: sourceCase.reported }, ctx),
  )
}

const findCollectionIdOfSource = async (sourceCase: SourceCase<SourceType>) => {
  const { plugin, candidates, ctx } = await readCandidatesOfSource(sourceCase)
  const folder = { ...itemNamedDune, type: "folder" as const }

  return findCollectionId(
    candidates,
    plugin.toCollectionIdentity(
      { ...folder, linkData: sourceCase.reported },
      ctx,
    ),
  )
}

describe("the identity of each source", () => {
  it.each(fileCases)(
    "finds the book file of the same $type file and not the other",
    async (fileCase) => {
      const match = await findLinkOfSource(fileCase)

      expect(match).toEqual({
        link: expect.objectContaining({ _id: "link-same" }),
        isUsingSameSourceCredentials: true,
      })
    },
  )

  it.each(fileCases.filter(({ type }) => type !== "opds"))(
    "finds the collection of the same $type folder and not the other",
    async (folderCase) => {
      await expect(findCollectionIdOfSource(folderCase)).resolves.toBe(
        "collection-same",
      )
    },
  )

  it("finds the collection of the same OPDS feed and not the other", async () => {
    await expect(findCollectionIdOfSource(folderOfOpdsCase)).resolves.toBe(
      "collection-same",
    )
  })

  it("finds the book file of another connector's library sync, without its credentials", async () => {
    const webdavCase = fileCases.find(({ type }) => type === "webdav")

    if (!webdavCase) throw new Error("No WebDAV case")

    const match = await findLinkOfSource(webdavCase, {
      connectorId: "connector-of-another-library-sync",
    })

    expect(match).toEqual({
      link: expect.objectContaining({ _id: "link-same" }),
      isUsingSameSourceCredentials: false,
    })
  })

  it("finds nothing for an item of a connector source without its connector", async () => {
    const webdavCase = sourceCase({
      type: "webdav",
      reported: { filePath: "/dune.epub" },
      stored: { filePath: "/dune.epub" },
      storedOfOtherItem: { connectorId: "connector", filePath: "/dune.epub" },
    })

    await expect(findLinkOfSource(webdavCase)).resolves.toBeUndefined()
    await expect(findCollectionIdOfSource(webdavCase)).resolves.toBeUndefined()
  })
})
