import { onTestFinished, type Mock } from "vitest"
import type createNano from "nano"
import { User } from "./couchDbEntities.js"
import {
  addBooksToList,
  addTagsToBookIfNotExist,
  doesCouchDatabaseExist,
  find,
  FIND_PAGE_SIZE,
  getOrCreateTagFromName,
  getOrCreateUserFromEmail,
  getSettings,
} from "./dbHelpers.js"
import { CouchRequestError } from "./couchRequestError.js"

type StoredDoc = {
  _id: string
  _rev: string
  rx_model: "book" | "tag"
  tags?: string[]
  books?: string[]
  _deleted?: true
}

const couchError = (status: number, message: string) =>
  new CouchRequestError(message, { status })

const createFakeDb = (
  docs: StoredDoc[],
  {
    beforeInsert,
  }: {
    beforeInsert?: (store: Map<string, StoredDoc>) => void
  } = {},
) => {
  const store = new Map(docs.map((doc) => [doc._id, doc]))
  const inserted: StoredDoc[] = []

  const fakeDb = {
    get: async (id: string) => {
      const doc = store.get(id)
      if (!doc || doc._deleted) throw couchError(404, "not_found")
      return { ...doc }
    },
    insert: async (doc: StoredDoc) => {
      beforeInsert?.(store)
      inserted.push(doc)
      store.set(doc._id, doc)
      return { ok: true, id: doc._id, rev: `${doc._rev}-next` }
    },
    fetchRevs: async ({ keys }: { keys: string[] }) => ({
      rows: keys.map(function toRevsRow(key) {
        const doc = store.get(key)

        if (!doc) return { key, error: "not_found" }

        return {
          key,
          id: key,
          value: { rev: doc._rev, ...(doc._deleted && { deleted: true }) },
        }
      }),
    }),
    // addTagsToBookIfNotExist and addBooksToList use only get, insert and
    // fetchRevs; nano's full DocumentScope surface is irrelevant to these
    // tests.
  } as unknown as createNano.DocumentScope<unknown>

  return { fakeDb, inserted, store }
}

describe("addTagsToBookIfNotExist", () => {
  it("adds the missing tags to the book when it already has one of them, and writes no tag", async () => {
    const { fakeDb, inserted, store } = createFakeDb([
      { _id: "book-1", _rev: "1", rx_model: "book", tags: ["tag-existing"] },
      {
        _id: "tag-existing",
        _rev: "1",
        rx_model: "tag",
        books: ["book-1"],
      },
      { _id: "tag-new", _rev: "1", rx_model: "tag", books: [] },
    ])

    await addTagsToBookIfNotExist(fakeDb, "book-1", ["tag-existing", "tag-new"])

    expect(store.get("book-1")?.tags).toEqual(["tag-existing", "tag-new"])
    expect(inserted.map((doc) => doc._id)).toEqual(["book-1"])
  })

  it("does not write the book when it already has every tag", async () => {
    const { fakeDb, inserted } = createFakeDb([
      {
        _id: "book-1",
        _rev: "1",
        rx_model: "book",
        tags: ["tag-a", "tag-b"],
      },
      { _id: "tag-a", _rev: "1", rx_model: "tag", books: ["book-1"] },
      { _id: "tag-b", _rev: "1", rx_model: "tag", books: ["book-1"] },
    ])

    const { bookUpdated } = await addTagsToBookIfNotExist(fakeDb, "book-1", [
      "tag-a",
      "tag-b",
    ])

    expect(bookUpdated).toBeNull()
    expect(inserted).toHaveLength(0)
  })

  it("adds only the live tags, without a deleted tag or one CouchDB never received", async () => {
    const { fakeDb, store } = createFakeDb([
      { _id: "book-1", _rev: "1", rx_model: "book", tags: [] },
      { _id: "tag-live", _rev: "1", rx_model: "tag", books: [] },
      {
        _id: "tag-deleted",
        _rev: "2",
        rx_model: "tag",
        books: [],
        _deleted: true,
      },
    ])

    const { appliedTagIds } = await addTagsToBookIfNotExist(fakeDb, "book-1", [
      "tag-live",
      "tag-deleted",
      "tag-unknown",
    ])

    expect(appliedTagIds).toEqual(["tag-live"])
    expect(store.get("book-1")?.tags).toEqual(["tag-live"])
  })

  it("writes nothing when none of the tags is live", async () => {
    const { fakeDb, inserted } = createFakeDb([
      { _id: "book-1", _rev: "1", rx_model: "book", tags: [] },
      {
        _id: "tag-deleted",
        _rev: "2",
        rx_model: "tag",
        books: [],
        _deleted: true,
      },
    ])

    const { appliedTagIds, bookUpdated } = await addTagsToBookIfNotExist(
      fakeDb,
      "book-1",
      ["tag-deleted"],
    )

    expect(appliedTagIds).toEqual([])
    expect(bookUpdated).toBeNull()
    expect(inserted).toHaveLength(0)
  })

  it("adds every tag to a book that has none of them", async () => {
    const { fakeDb, store } = createFakeDb([
      { _id: "book-1", _rev: "1", rx_model: "book", tags: [] },
      { _id: "tag-a", _rev: "1", rx_model: "tag", books: [] },
      { _id: "tag-b", _rev: "1", rx_model: "tag", books: [] },
    ])

    await addTagsToBookIfNotExist(fakeDb, "book-1", ["tag-a", "tag-b"])

    expect(store.get("book-1")?.tags).toEqual(["tag-a", "tag-b"])
  })
})

type StoredTag = { _id: string; _rev: string; rx_model: "tag"; name: string }

const createTagsDb = (tags: StoredTag[]) => {
  const insert = vi.fn(async function writeTag() {
    return { ok: true, id: "tag-new", rev: "1" }
  })
  const find = vi.fn(async function findTagsNamed({
    selector,
  }: {
    selector: { rx_model?: unknown; name?: unknown }
  }) {
    return {
      docs: tags.filter(
        (tag) =>
          tag.rx_model === selector.rx_model && tag.name === selector.name,
      ),
    }
  })

  return { db: { find, insert }, find, insert }
}

describe("getOrCreateTagFromName", () => {
  it("gives the tag that has the name, and creates no tag", async () => {
    const { db, insert } = createTagsDb([
      { _id: "tag-1", _rev: "1", rx_model: "tag", name: "classic" },
      { _id: "tag-2", _rev: "1", rx_model: "tag", name: "sci-fi" },
    ])

    await expect(getOrCreateTagFromName(db, "sci-fi")).resolves.toEqual({
      id: "tag-2",
      created: false,
    })
    expect(insert).not.toHaveBeenCalled()
  })

  it("creates the tag when no tag has the name", async () => {
    const { db, insert } = createTagsDb([
      { _id: "tag-1", _rev: "1", rx_model: "tag", name: "classic" },
    ])

    await expect(getOrCreateTagFromName(db, "sci-fi")).resolves.toEqual({
      id: "tag-new",
      created: true,
    })
    expect(insert).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ rx_model: "tag", name: "sci-fi", books: [] }),
    )
  })

  it("fails after the retries of one lookup while CouchDB fails", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] })
    onTestFinished(function restoreRealTimers() {
      vi.useRealTimers()
    })
    const serverError = couchError(500, "Internal Server Error")
    const find = vi.fn(async function failLookup() {
      throw serverError
    })
    const firstLookupAndHundredRetries = 101

    const failing = expect(
      getOrCreateTagFromName({ find, insert: vi.fn() }, "classic"),
    ).rejects.toBe(serverError)
    await vi.runAllTimersAsync()
    await failing

    expect(find).toHaveBeenCalledTimes(firstLookupAndHundredRetries)
  })
})

describe("addBooksToList", () => {
  it("adds each missing book once, after the books the list holds", async () => {
    const { fakeDb, store } = createFakeDb([
      { _id: "tag-classic", _rev: "1", rx_model: "tag", books: ["book-dune"] },
    ])

    const { addedBookIds } = await addBooksToList(
      fakeDb,
      "tag",
      "tag-classic",
      ["book-messiah", "book-dune", "book-messiah"],
    )

    expect(addedBookIds).toEqual(["book-messiah"])
    expect(store.get("tag-classic")?.books).toEqual([
      "book-dune",
      "book-messiah",
    ])
  })

  it("reads the list again after a conflict, and keeps the book that the other write added", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] })
    onTestFinished(function restoreRealTimers() {
      vi.useRealTimers()
    })
    const writeFromDeviceFirst = vi
      .fn<(store: Map<string, StoredDoc>) => void>()
      .mockImplementationOnce(function addBookFromDevice(store) {
        store.set("tag-classic", {
          _id: "tag-classic",
          _rev: "2",
          rx_model: "tag",
          books: ["book-device"],
        })

        throw couchError(409, "Document update conflict.")
      })
    const { fakeDb, store } = createFakeDb(
      [{ _id: "tag-classic", _rev: "1", rx_model: "tag", books: [] }],
      { beforeInsert: writeFromDeviceFirst },
    )

    const adding = addBooksToList(fakeDb, "tag", "tag-classic", ["book-dune"])
    await vi.runAllTimersAsync()

    await expect(adding).resolves.toMatchObject({
      addedBookIds: ["book-dune"],
    })
    expect(store.get("tag-classic")?.books).toEqual([
      "book-device",
      "book-dune",
    ])
  })

  it("fails after the retries of one read while CouchDB fails", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] })
    onTestFinished(function restoreRealTimers() {
      vi.useRealTimers()
    })
    const serverError = couchError(500, "Internal Server Error")
    const get = vi.fn(async function failRead() {
      throw serverError
    })
    const firstReadAndHundredRetries = 101

    const failing = expect(
      addBooksToList({ get, insert: vi.fn() }, "tag", "tag-classic", [
        "book-dune",
      ]),
    ).rejects.toBe(serverError)
    await vi.runAllTimersAsync()
    await failing

    expect(get).toHaveBeenCalledTimes(firstReadAndHundredRetries)
  })
})

const createPagedFind = <D>(docs: D[]) =>
  vi.fn(async function findPage({
    limit = 25,
    bookmark,
  }: createNano.MangoQuery) {
    const start = Number(bookmark ?? 0)
    const end = start + limit

    return { docs: docs.slice(start, end), bookmark: String(end) }
  })

describe("find", () => {
  it("returns every match, resuming each page from the previous bookmark", async () => {
    const books = Array.from(
      { length: FIND_PAGE_SIZE * 2 + 1 },
      (_, index) => ({ _id: `book-${index}`, _rev: "1", rx_model: "book" }),
    )
    const findPage = createPagedFind(books)
    // Only find is exercised; nano's full DocumentScope surface is
    // irrelevant to these tests.
    const db = {
      find: findPage,
    } as unknown as createNano.DocumentScope<unknown>

    await expect(find(db, "book", {})).resolves.toHaveLength(books.length)
    expect(findPage.mock.calls.map(([query]) => query.bookmark)).toEqual([
      undefined,
      String(FIND_PAGE_SIZE),
      String(FIND_PAGE_SIZE * 2),
    ])
  })
})

describe("getOrCreateUserFromEmail", () => {
  const email = "reader@example.com"
  const existingUser = new User(`org.couchdb.user:${email}`, email, "secret")
  existingUser._rev = "3-abc"
  const legacyUser = new User(
    "org.couchdb.user:Reader@Example.com",
    "Reader@Example.com",
    "secret",
  )
  const createOtherUsers = (count: number) =>
    Array.from(
      { length: count },
      (_, index) =>
        new User(
          `org.couchdb.user:other-${index}@example.com`,
          `other-${index}@example.com`,
          "secret",
        ),
    )

  const createFakeServer = ({
    users,
    dbExists,
    insert = vi.fn().mockResolvedValue({ ok: true, rev: "4-def" }),
    getUserDoc = vi.fn(async function getUserDocIfExists(id: string) {
      const doc = users.find((candidate) => candidate._id === id)
      if (!doc) throw couchError(404, "not_found")
      return doc
    }),
  }: {
    users: User[]
    dbExists: boolean
    insert?: Mock
    getUserDoc?: Mock
  }) => {
    const usersDb = {
      get: getUserDoc,
      find: createPagedFind(users),
      insert,
    }
    const get = vi.fn(async function getDatabaseIfExists() {
      if (dbExists) return { db_name: "userdb" }
      throw couchError(404, "not_found")
    })

    return {
      // Only `_users` get/find/insert and `db.get` are exercised; nano's full
      // ServerScope surface is irrelevant to these tests.
      server: {
        use: function useUsersDb() {
          return usersDb
        },
        db: { get },
      } as unknown as createNano.ServerScope,
      usersDb,
    }
  }

  it("returns an existing user whose database exists without rewriting it", async () => {
    const { server, usersDb } = createFakeServer({
      users: [existingUser],
      dbExists: true,
    })

    await expect(getOrCreateUserFromEmail(server, email)).resolves.toEqual({
      user: existingUser,
      userDbPending: false,
    })
    expect(usersDb.insert).not.toHaveBeenCalled()
  })

  it("re-saves an existing user whose database is missing so couch_peruser recreates it", async () => {
    const { server, usersDb } = createFakeServer({
      users: [existingUser],
      dbExists: false,
    })

    await expect(getOrCreateUserFromEmail(server, email)).resolves.toEqual({
      user: existingUser,
      userDbPending: true,
    })
    expect(usersDb.insert).toHaveBeenCalledWith(existingUser, existingUser._id)
  })

  it("treats a conflict on the re-save as a concurrent sign-in having done it", async () => {
    const { server } = createFakeServer({
      users: [existingUser],
      dbExists: false,
      insert: vi.fn().mockRejectedValue(couchError(409, "conflict")),
    })

    await expect(getOrCreateUserFromEmail(server, email)).resolves.toEqual({
      user: existingUser,
      userDbPending: true,
    })
  })

  it("rethrows any other failure of the re-save", async () => {
    const { server } = createFakeServer({
      users: [existingUser],
      dbExists: false,
      insert: vi.fn().mockRejectedValue(couchError(401, "unauthorized")),
    })

    await expect(getOrCreateUserFromEmail(server, email)).rejects.toThrow(
      "unauthorized",
    )
  })

  it("creates the user on first sign-in", async () => {
    const { server, usersDb } = createFakeServer({ users: [], dbExists: false })

    const result = await getOrCreateUserFromEmail(server, email)

    expect(result.userDbPending).toBe(true)
    expect(result.user.name).toBe(email)
    expect(usersDb.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: `org.couchdb.user:${email}`,
        name: email,
      }),
      `org.couchdb.user:${email}`,
    )
  })

  it("finds the user by the normalized email", async () => {
    const { server, usersDb } = createFakeServer({
      users: [existingUser],
      dbExists: true,
    })

    await expect(
      getOrCreateUserFromEmail(server, " Reader@Example.com "),
    ).resolves.toEqual({ user: existingUser, userDbPending: false })
    expect(usersDb.insert).not.toHaveBeenCalled()
  })

  it("reuses a legacy user whose doc kept its original casing", async () => {
    const { server, usersDb } = createFakeServer({
      users: [legacyUser],
      dbExists: true,
    })

    await expect(getOrCreateUserFromEmail(server, email)).resolves.toEqual({
      user: legacyUser,
      userDbPending: false,
    })
    expect(usersDb.insert).not.toHaveBeenCalled()
  })

  it("reuses a legacy user past the first page of _users", async () => {
    const { server, usersDb } = createFakeServer({
      users: [...createOtherUsers(FIND_PAGE_SIZE), legacyUser],
      dbExists: true,
    })

    await expect(getOrCreateUserFromEmail(server, email)).resolves.toEqual({
      user: legacyUser,
      userDbPending: false,
    })
    expect(usersDb.insert).not.toHaveBeenCalled()
  })

  it("stops reading _users at the page holding the legacy user", async () => {
    const { server, usersDb } = createFakeServer({
      users: [
        ...createOtherUsers(FIND_PAGE_SIZE - 1),
        legacyUser,
        ...createOtherUsers(1),
      ],
      dbExists: true,
    })

    await getOrCreateUserFromEmail(server, email)

    expect(usersDb.find).toHaveBeenCalledTimes(1)
  })

  it("prefers the normalized doc when a legacy casing also exists", async () => {
    const { server } = createFakeServer({
      users: [legacyUser, existingUser],
      dbExists: true,
    })

    const result = await getOrCreateUserFromEmail(server, email)

    expect(result.user).toBe(existingUser)
  })

  it("creates the user with the normalized email", async () => {
    const { server, usersDb } = createFakeServer({ users: [], dbExists: false })

    const result = await getOrCreateUserFromEmail(server, " New@Example.com")

    expect(result.user.name).toBe("new@example.com")
    expect(usersDb.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: "org.couchdb.user:new@example.com",
        email: "new@example.com",
      }),
      "org.couchdb.user:new@example.com",
    )
  })

  it("rethrows lookup failures other than not found", async () => {
    const { server, usersDb } = createFakeServer({
      users: [],
      dbExists: true,
      getUserDoc: vi.fn().mockRejectedValue(couchError(500, "boom")),
    })

    await expect(getOrCreateUserFromEmail(server, email)).rejects.toThrow(
      "boom",
    )
    expect(usersDb.insert).not.toHaveBeenCalled()
  })
})

describe("doesCouchDatabaseExist", () => {
  const createFakeServer = (get: Mock) =>
    // Only `db.get` is exercised; nano's full ServerScope surface is
    // irrelevant to these tests.
    ({ db: { get } }) as unknown as createNano.ServerScope

  it("is true when the database answers", async () => {
    const get = vi.fn().mockResolvedValue({ db_name: "userdb-1" })

    await expect(
      doesCouchDatabaseExist(createFakeServer(get), "userdb-1"),
    ).resolves.toBe(true)
  })

  it("is false when the database is missing", async () => {
    const get = vi.fn().mockRejectedValue(couchError(404, "not_found"))

    await expect(
      doesCouchDatabaseExist(createFakeServer(get), "userdb-1"),
    ).resolves.toBe(false)
  })

  it("rethrows any other failure", async () => {
    const get = vi.fn().mockRejectedValue(couchError(401, "unauthorized"))

    await expect(
      doesCouchDatabaseExist(createFakeServer(get), "userdb-1"),
    ).rejects.toThrow("unauthorized")
  })
})

describe("getSettings", () => {
  const dbFailingWith = (error: Error) =>
    // Only `db.get` is exercised; nano's full DocumentScope surface is not.
    ({
      get: vi.fn().mockRejectedValue(error),
    }) as unknown as createNano.DocumentScope<unknown>

  it("is null when the account has no settings document", async () => {
    await expect(
      getSettings(dbFailingWith(couchError(404, "not_found"))),
    ).resolves.toBeNull()
  })

  it("rethrows any other failure", async () => {
    await expect(
      getSettings(dbFailingWith(couchError(401, "unauthorized"))),
    ).rejects.toThrow("unauthorized")
  })
})
