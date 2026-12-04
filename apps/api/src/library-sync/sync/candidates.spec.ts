import type { LinkDataForSource, SourceType } from "@oboku/shared"
import { describe, expect, it, vi } from "vitest"
import { getPlugin } from "../../plugins/plugins.js"
import type { SyncContext, SyncItemIdentity } from "../../plugins/types.js"
import { readCandidates } from "./candidates.js"

type StoredDocument = { _id: string; _rev: string; rx_model: string }

const createUserDb = ({
  links = [],
  collections = [],
}: {
  links?: StoredDocument[]
  collections?: StoredDocument[]
}) => ({
  find: vi.fn(async function findDocumentsOfModel({
    selector,
  }: {
    selector: { rx_model: string }
  }) {
    const docs = selector.rx_model === "link" ? links : collections

    return { docs: structuredClone(docs) }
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

const idsOf = (resources: ReadonlyArray<{ _id: string }>) =>
  resources.map(({ _id }) => _id)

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

    expect(
      idsOf(
        candidates.findLinks(
          webdavIdentity({ connectorId: "connector", filePath: "/dune.epub" }),
        ),
      ),
    ).toEqual(["link-dune"])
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

    expect(
      candidates.findLinks(
        webdavIdentity({ connectorId: "connector", filePath: "/dune.epub" }),
      ),
    ).toEqual([])
    expect(
      candidates.findLinks(
        webdavIdentity({ connectorId: "connector", filePath: "1" }),
      ),
    ).toEqual([])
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

    expect(
      idsOf(
        candidates.findLinks(
          webdavIdentity({
            connectorId: "connector",
            filePath: "/dune.epub",
            etag: undefined,
          }),
        ),
      ),
    ).toEqual(["link-dune"])
  })

  it("finds only a book file with empty data for an identity with no field", async () => {
    const candidates = await readCandidates({
      db: createUserDb({
        links: [
          linkOf("link-empty", "file", {}),
          linkOf("link-dune", "file", { filename: "dune.epub" }),
        ],
      }),
      sourceType: "file",
    })

    expect(
      idsOf(
        candidates.findLinks({
          type: "file",
          data: { filename: undefined },
          isUsingSameSourceCredentials: true,
        }),
      ),
    ).toEqual(["link-empty"])
  })

  it("matches the composed and decomposed forms of a name, as CouchDB's collation does", async () => {
    const candidates = await readCandidates({
      db: createUserDb({
        links: [
          linkOf("link-cafe", "webdav", {
            connectorId: "connector",
            filePath: "/Café.epub",
          }),
        ],
      }),
      sourceType: "webdav",
    })

    expect(
      idsOf(
        candidates.findLinks(
          webdavIdentity({ connectorId: "connector", filePath: "/Café.epub" }),
        ),
      ),
    ).toEqual(["link-cafe"])
  })

  it("returns the book files of one identity in the order of their ids, with the credentials flag of the identity", async () => {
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

    const links = candidates.findLinks(webdavIdentity(data, false))

    expect(idsOf(links)).toEqual(["link-a", "link-b", "link-c"])
    expect(links.map((link) => link.isUsingSameSourceCredentials)).toEqual([
      false,
      false,
      false,
    ])
  })

  it("finds the book file a run created or changed, under its new identity only", async () => {
    const dune = { connectorId: "connector", filePath: "/dune.epub" }
    const emma = { connectorId: "connector", filePath: "/emma.epub" }
    const candidates = await readCandidates({
      db: createUserDb({ links: [linkOf("link-dune", "webdav", dune)] }),
      sourceType: "webdav",
    })
    candidates.findLinks(webdavIdentity(dune))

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

    expect(idsOf(candidates.findLinks(webdavIdentity(dune)))).toEqual([
      "link-new",
    ])
    expect(idsOf(candidates.findLinks(webdavIdentity(emma)))).toEqual([
      "link-dune",
    ])
  })

  it("finds a collection by its link type and link data, and no longer once it is gone", async () => {
    const series = { connectorId: "connector", filePath: "/series" }
    const candidates = await readCandidates({
      db: createUserDb({
        collections: [
          collectionOf("collection-series", "webdav", series),
          collectionOf("collection-of-server", "server", series),
        ],
      }),
      sourceType: "webdav",
    })

    expect(idsOf(candidates.findCollections(webdavIdentity(series)))).toEqual([
      "collection-series",
    ])

    candidates.setCollection("collection-series", undefined)

    expect(candidates.findCollections(webdavIdentity(series))).toEqual([])
  })

  it("finds nothing for an item without an identity", async () => {
    const candidates = await readCandidates({
      db: createUserDb({
        links: [linkOf("link-dune", "webdav", { filePath: "/dune.epub" })],
      }),
      sourceType: "webdav",
    })

    expect(candidates.findLinks(undefined)).toEqual([])
    expect(candidates.findCollections(undefined)).toEqual([])
  })
})

type SourceCase<T extends SourceType> = {
  type: T
  /** What the source reports for the item, as the sync gets it. */
  reported: LinkDataForSource<T>
  /** The stored data of the same file or folder, from an earlier sync. */
  stored: LinkDataForSource<T>
  /** The stored data of another file or folder. */
  other: LinkDataForSource<T>
}

const sourceCase = <T extends SourceType>(sourceCase: SourceCase<T>) =>
  sourceCase

const fileCases = [
  sourceCase({
    type: "DRIVE",
    reported: { fileId: "dune" },
    stored: { fileId: "dune" },
    other: { fileId: "emma" },
  }),
  sourceCase({
    type: "dropbox",
    reported: { fileId: "dune" },
    stored: { fileId: "dune" },
    other: { fileId: "emma" },
  }),
  sourceCase({
    type: "one-drive",
    reported: { driveId: "drive", fileId: "dune" },
    stored: { driveId: "drive", fileId: "dune" },
    other: { driveId: "other-drive", fileId: "dune" },
  }),
  sourceCase({
    type: "file",
    reported: { filename: "dune.epub" },
    stored: { filename: "dune.epub" },
    other: { filename: "emma.epub" },
  }),
  sourceCase({
    type: "URI",
    reported: {
      url: "https://example.com/dune.epub",
      proxyThroughServer: true,
    },
    stored: { url: "https://example.com/dune.epub" },
    other: { url: "https://example.com/emma.epub" },
  }),
  sourceCase({
    type: "webdav",
    reported: { connectorId: "connector", filePath: "/dune.epub", etag: "2" },
    stored: { connectorId: "connector", filePath: "/dune.epub", etag: "1" },
    other: { connectorId: "other-connector", filePath: "/dune.epub" },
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
    other: {
      connectorId: "connector",
      mountId: "other-mount",
      filePath: "/dune.epub",
    },
  }),
  sourceCase({
    type: "server",
    reported: { connectorId: "connector", filePath: "/dune.epub", etag: "2" },
    stored: { connectorId: "connector", filePath: "/dune.epub", etag: "1" },
    other: { connectorId: "connector", filePath: "/emma.epub" },
  }),
  sourceCase({
    type: "synology-drive",
    reported: { connectorId: "connector", fileId: "882" },
    stored: { connectorId: "connector", fileId: "882" },
    other: { connectorId: "connector", fileId: "883" },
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
    other: {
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
  other: {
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
  { type, stored, other }: SourceCase<SourceType>,
  { connectorId = "connector" }: { connectorId?: string } = {},
) => {
  const plugin = getPlugin(type)

  if (!plugin) throw new Error(`No source plugin for ${type}`)

  const candidates = await readCandidates({
    db: createUserDb({
      links: [
        linkOf("link-same", type, stored),
        linkOf("link-other", type, other),
      ],
      collections: [
        collectionOf("collection-same", type, stored),
        collectionOf("collection-other", type, other),
      ],
    }),
    sourceType: type,
  })

  return { plugin, candidates, ctx: toSyncContext(connectorId) }
}

const itemNamedDune = { name: "Dune", modifiedAt: "2026-11-01T10:00:00.000Z" }

const findLinksOfSource = async (
  sourceCase: SourceCase<SourceType>,
  options?: { connectorId?: string },
) => {
  const { plugin, candidates, ctx } = await readCandidatesOfSource(
    sourceCase,
    options,
  )
  const file = { ...itemNamedDune, type: "file" as const }

  return candidates.findLinks(
    plugin.toLinkIdentity({ ...file, linkData: sourceCase.reported }, ctx),
  )
}

const findCollectionsOfSource = async (sourceCase: SourceCase<SourceType>) => {
  const { plugin, candidates, ctx } = await readCandidatesOfSource(sourceCase)
  const folder = { ...itemNamedDune, type: "folder" as const }

  return candidates.findCollections(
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
      const links = await findLinksOfSource(fileCase)

      expect(links).toEqual([
        expect.objectContaining({
          _id: "link-same",
          isUsingSameSourceCredentials: true,
        }),
      ])
    },
  )

  it.each(fileCases.filter(({ type }) => type !== "opds"))(
    "finds the collection of the same $type folder and not the other",
    async (folderCase) => {
      const collections = await findCollectionsOfSource(folderCase)

      expect(idsOf(collections)).toEqual(["collection-same"])
    },
  )

  it("finds the collection of the same OPDS feed and not the other", async () => {
    const collections = await findCollectionsOfSource(folderOfOpdsCase)

    expect(idsOf(collections)).toEqual(["collection-same"])
  })

  it("finds the book file of another connector's library sync, without its credentials", async () => {
    const webdavCase = fileCases.find(({ type }) => type === "webdav")

    if (!webdavCase) throw new Error("No WebDAV case")

    const links = await findLinksOfSource(webdavCase, {
      connectorId: "connector-of-another-library-sync",
    })

    expect(links).toEqual([
      expect.objectContaining({
        _id: "link-same",
        isUsingSameSourceCredentials: false,
      }),
    ])
  })

  it("finds nothing for an item of a connector source without its connector", async () => {
    const webdavCase = sourceCase({
      type: "webdav",
      reported: { filePath: "/dune.epub" },
      stored: { filePath: "/dune.epub" },
      other: { connectorId: "connector", filePath: "/dune.epub" },
    })

    await expect(findLinksOfSource(webdavCase)).resolves.toEqual([])
    await expect(findCollectionsOfSource(webdavCase)).resolves.toEqual([])
  })
})
