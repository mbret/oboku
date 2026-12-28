import type createNano from "nano"
import { describe, expect, it, vi } from "vitest"
import { migrateBookLists } from "./bookLists.js"

const USER_EMAIL = "reader@example.com"
const USER_DB_NAME = `userdb-${Buffer.from(USER_EMAIL).toString("hex")}`

type StoredDoc = { _id: string; rx_model: string; [field: string]: unknown }

const book = (_id: string, fields: Partial<StoredDoc> = {}): StoredDoc => ({
  _id,
  rx_model: "book",
  collections: [],
  tags: [],
  ...fields,
})

const shelf = (_id: string, books?: string[]): StoredDoc => ({
  _id,
  rx_model: "obokucollection",
  ...(books && { books }),
})

const tag = (_id: string, books: string[]): StoredDoc => ({
  _id,
  rx_model: "tag",
  books,
})

/**
 * One user database, which refuses a write without the current `_rev`. A
 * `deviceEdit` reaches it after the migration read it and before its first
 * write.
 */
const createUserDb = (
  docs: StoredDoc[],
  { deviceEdit }: { deviceEdit?: StoredDoc } = {},
) => {
  const docsById = new Map<string, StoredDoc>()
  const revisionsById = new Map<string, number>()
  const pendingDeviceEdits = deviceEdit ? [deviceEdit] : []
  const toRev = (id: string) => `${revisionsById.get(id)}-a`
  const save = ({ _rev, ...doc }: StoredDoc) => {
    docsById.set(doc._id, structuredClone(doc))
    revisionsById.set(doc._id, (revisionsById.get(doc._id) ?? 0) + 1)
  }
  const read = (doc: StoredDoc) => ({
    ...structuredClone(doc),
    _rev: toRev(doc._id),
  })

  docs.forEach(save)

  const bulk = vi.fn(async function writeDocs({ docs }: { docs: StoredDoc[] }) {
    pendingDeviceEdits.splice(0).forEach(save)

    return docs.map(function writeDoc(doc) {
      const isCurrentRevision = doc._rev === toRev(doc._id)

      if (!isCurrentRevision) return { id: doc._id, error: "conflict" }

      save(doc)

      return { id: doc._id, rev: toRev(doc._id) }
    })
  })
  const userDb = {
    find: async function findOfModel({
      selector: { rx_model },
    }: {
      selector: { rx_model: string }
    }) {
      return {
        docs: Array.from(docsById.values())
          .filter((doc) => doc.rx_model === rx_model)
          .map(read),
        bookmark: "last-page",
      }
    },
    fetch: async function readDocs({ keys }: { keys: string[] }) {
      return {
        rows: keys.map(function toRow(key) {
          const doc = docsById.get(key)

          return { key, doc: doc && read(doc) }
        }),
      }
    },
    bulk,
  }

  const migrate = () =>
    migrateBookLists({
      use: function useDatabase(dbName: string) {
        return dbName === "_users"
          ? {
              find: async function findUsers() {
                return { docs: [{ name: USER_EMAIL }] }
              },
            }
          : userDb
      },
      db: {
        list: async function listDatabases() {
          return [USER_DB_NAME]
        },
      },
      // The migration calls no other member of nano's server scope.
    } as unknown as createNano.ServerScope)

  return { docsById, save, bulk, migrate }
}

describe("migrateBookLists", () => {
  it("gives each book the shelves and tags that list it, keeps those that only the book lists, and empties the lists", async () => {
    const { docsById, migrate } = createUserDb([
      book("dune", { collections: ["sci-fi"], tags: ["read"], title: "Dune" }),
      book("emma"),
      shelf("sci-fi", ["dune"]),
      shelf("classics", ["dune", "emma", "emma", "deleted-book"]),
      tag("read", []),
      tag("favorite", ["emma"]),
    ])

    await expect(migrate()).resolves.toEqual({
      usersMigrated: 1,
      booksUpdated: 2,
      listsUpdated: 3,
      refusedWrites: 0,
    })
    expect([...docsById.values()]).toEqual([
      book("dune", {
        collections: ["sci-fi", "classics"],
        tags: ["read"],
        title: "Dune",
      }),
      book("emma", { collections: ["classics"], tags: ["favorite"] }),
      shelf("sci-fi", []),
      shelf("classics", []),
      tag("read", []),
      tag("favorite", []),
    ])
  })

  it("writes the books before it empties their lists", async () => {
    const { migrate, bulk } = createUserDb([
      book("dune"),
      shelf("sci-fi", ["dune"]),
    ])

    await migrate()

    expect(
      bulk.mock.calls.map(([{ docs }]) => docs.map(({ _id }) => _id)),
    ).toEqual([["dune"], ["sci-fi"]])
  })

  it("leaves a book that a device changed during the run in its lists, for the next run", async () => {
    const { docsById, migrate } = createUserDb(
      [book("dune"), book("emma"), shelf("classics", ["dune", "emma"])],
      { deviceEdit: book("dune", { title: "Dune" }) },
    )

    await expect(migrate()).resolves.toEqual({
      usersMigrated: 1,
      booksUpdated: 1,
      listsUpdated: 1,
      refusedWrites: 1,
    })
    expect(docsById.get("classics")?.books).toEqual(["dune"])

    await migrate()

    expect(docsById.get("dune")).toEqual(
      book("dune", { collections: ["classics"], title: "Dune" }),
    )
    expect(docsById.get("classics")?.books).toEqual([])
  })

  it("leaves a shelf that a device changed during the run as it is, for the next run", async () => {
    const renamedShelf = { ...shelf("classics", ["dune"]), title: "Classics" }
    const { docsById, migrate } = createUserDb(
      [book("dune"), shelf("classics", ["dune"])],
      { deviceEdit: renamedShelf },
    )

    await expect(migrate()).resolves.toEqual({
      usersMigrated: 1,
      booksUpdated: 1,
      listsUpdated: 0,
      refusedWrites: 1,
    })
    expect(docsById.get("classics")).toEqual(renamedShelf)

    await expect(migrate()).resolves.toEqual({
      usersMigrated: 1,
      booksUpdated: 0,
      listsUpdated: 1,
      refusedWrites: 0,
    })
    expect(docsById.get("classics")).toEqual({ ...renamedShelf, books: [] })
  })

  it("does not put a book back on a shelf that the user took it off after a first run", async () => {
    const { docsById, save, bulk, migrate } = createUserDb([
      book("dune"),
      shelf("sci-fi", ["dune"]),
    ])
    await migrate()
    save(book("dune"))
    bulk.mockClear()

    await expect(migrate()).resolves.toEqual({
      usersMigrated: 0,
      booksUpdated: 0,
      listsUpdated: 0,
      refusedWrites: 0,
    })

    expect(docsById.get("dune")?.collections).toEqual([])
    expect(bulk).not.toHaveBeenCalled()
  })

  it("migrates a user whose documents lack the fields", async () => {
    const { docsById, migrate } = createUserDb([
      { _id: "dune", rx_model: "book" },
      shelf("sci-fi", ["dune"]),
      shelf("comics"),
    ])

    await migrate()

    expect(docsById.get("dune")).toEqual(
      book("dune", { collections: ["sci-fi"] }),
    )
    expect(docsById.get("comics")).toEqual(shelf("comics"))
  })
})
