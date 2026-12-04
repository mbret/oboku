import { Logger } from "@nestjs/common"
import createNano, { type RequestError } from "nano"
import {
  type SafeMangoQuery,
  type InsertAbleBookDocType,
  type CollectionDocType,
  createBookDefaults,
  type DocType,
  type ModelOf,
  type SecretDocType,
  type SettingsDocType,
  type TagsDocType,
  isShallowEqual,
  waitForAll,
} from "@oboku/shared"
import { emailToCouchUserDocId, emailToUserDbName } from "./couch.service.js"
import { normalizeEmail } from "../features/postgres/user-postgres.service.js"
import { User } from "./couchDbEntities.js"
import { generatePassword } from "./generatePassword.js"
import { findOne } from "./findOne.js"
import { fetchDocumentStates } from "./fetchDocumentStates.js"
import { isRecord } from "../http/isRecord.js"

const waitForRandomTime = (min: number, max: number) =>
  new Promise((resolve) =>
    setTimeout(resolve, Math.floor(Math.random() * (max - min + 1) + min)),
  )

export { findOne }

const logger = new Logger("dbHelpers")

export const createUser = async (
  db: createNano.ServerScope,
  username: string,
  password: string,
): Promise<User> => {
  const obokuDb = db.use("_users")
  const newUser = new User(emailToCouchUserDocId(username), username, password)

  const response = await obokuDb.insert(newUser, newUser._id)

  if (!response.ok) {
    throw new Error("Error when creating user")
  }

  newUser._rev = response.rev
  return newUser
}

/** Nano attaches `statusCode` to `Error` for Couch HTTP failures; `Error` typings omit it. */
function isCouchRequestError(
  error: unknown,
): error is RequestError & { statusCode: number } {
  if (!(error instanceof Error)) return false
  if (!("statusCode" in error)) return false
  const statusCode = (error as Error & { statusCode: unknown }).statusCode
  return typeof statusCode === "number"
}

export function isCouchNotFound(error: unknown): boolean {
  return isCouchRequestError(error) && error.statusCode === 404
}

export function isCouchMissingDatabase(error: unknown): boolean {
  return (
    isCouchRequestError(error) &&
    error.statusCode === 404 &&
    error.reason === "Database does not exist."
  )
}

export function isCouchConflict(error: unknown): boolean {
  return isCouchRequestError(error) && error.statusCode === 409
}

export async function doesCouchDatabaseExist(
  server: createNano.ServerScope,
  dbName: string,
) {
  try {
    await server.db.get(dbName)
    return true
  } catch (error) {
    if (isCouchNotFound(error)) return false
    throw error
  }
}

/**
 * Destroys the database before the `_users` doc so the database can never
 * outlive its user: a later sign-up with the same email must start empty.
 */
export const deleteCouchUser = async (
  db: createNano.ServerScope,
  email: string,
) => {
  const dbName = emailToUserDbName(email)

  try {
    await db.db.destroy(dbName)
  } catch (error) {
    if (!isCouchNotFound(error)) throw error
  }

  const usersDb = db.use("_users")
  const docId = emailToCouchUserDocId(email)
  try {
    const doc = await usersDb.get(docId)
    await usersDb.destroy(docId, doc._rev)
  } catch (error) {
    if (isCouchNotFound(error)) return
    throw error
  }
}

/**
 * Users created before emails were normalized keep their original casing in
 * `name` and `_id`, so they cannot be fetched by the normalized doc id.
 */
async function findLegacyCouchUserByNormalizedName(
  usersDb: createNano.DocumentScope<User>,
  email: string,
): Promise<User | undefined> {
  for await (const users of findPages(usersDb, {
    selector: { type: "user" },
  })) {
    const legacyUser = users.find((doc) => normalizeEmail(doc.name) === email)

    if (legacyUser) return legacyUser
  }

  return undefined
}

async function findCouchUserFromEmail(
  db: createNano.ServerScope,
  rawEmail: string,
): Promise<User | undefined> {
  const email = normalizeEmail(rawEmail)
  const usersDb = db.use<User>("_users")

  try {
    return await usersDb.get(emailToCouchUserDocId(email))
  } catch (error) {
    if (!isCouchNotFound(error)) throw error
  }

  return findLegacyCouchUserByNormalizedName(usersDb, email)
}

/**
 * couch_peruser re-runs its create-database-and-set-security step on every
 * change to a `_users` doc, so re-saving the doc unchanged makes it recreate a
 * database that vanished under a live user. A conflict means a concurrent
 * sign-in already did so.
 */
async function touchCouchUser(db: createNano.ServerScope, user: User) {
  const usersDb = db.use<User>("_users")

  try {
    await usersDb.insert(user, user._id)
  } catch (error) {
    if (!isCouchConflict(error)) throw error
  }
}

/**
 * Resolves the CouchDB user for an email, creating it on first sign-in.
 * `userDbPending` is true while couch_peruser is creating the user's database,
 * for a new user or to replace one that vanished under an existing user, so
 * callers must wait for it before handing the database out.
 */
export const getOrCreateUserFromEmail = async (
  db: createNano.ServerScope,
  rawEmail: string,
): Promise<{ user: User; userDbPending: boolean }> => {
  const user = await findCouchUserFromEmail(db, rawEmail)

  if (!user) {
    const createdUser = await createUser(
      db,
      normalizeEmail(rawEmail),
      generatePassword(),
    )

    return { user: createdUser, userDbPending: true }
  }

  const dbName = emailToUserDbName(user.name)

  if (await doesCouchDatabaseExist(db, dbName)) {
    return { user, userDbPending: false }
  }

  logger.warn(
    `User database ${dbName} is missing for ${user.email}, asking couch_peruser to recreate it`,
  )
  await touchCouchUser(db, user)

  return { user, userDbPending: true }
}

export async function atomicUpdate<
  M extends DocType["rx_model"],
  K extends ModelOf<M>,
>(
  db: Pick<createNano.DocumentScope<unknown>, "get" | "insert">,
  rxModel: M,
  id: string,
  cb: (oldData: createNano.DocumentGetResponse & K) => Partial<K>,
) {
  return retryFn(async () => {
    const doc = (await db.get(id)) as createNano.DocumentGetResponse & K
    const newDoc = cb(doc)
    const { rx_model, ...rest } = newDoc

    if (rxModel !== doc.rx_model) throw new Error("Invalid document type")

    if (isShallowEqual(doc, newDoc)) return null

    const response = await db.insert({
      ...rest,
      rx_model,
      _rev: doc._rev,
      _id: doc._id,
    })

    return response
  })
}

export const insert = async <
  M extends DocType["rx_model"],
  D extends ModelOf<M>,
>(
  db: createNano.DocumentScope<unknown>,
  rxModel: M,
  data: Omit<D, "rx_model" | "_id" | "_rev">,
) => {
  const finalData = { ...data, rx_model: rxModel }

  const doc = await db.insert(finalData as any)

  if (!doc.ok) throw new Error("Unable to create document")

  return doc
}

/**
 * Fetches the singleton settings document, or `null` when the account has
 * none yet. Any other failure throws, so a caller never takes it for the
 * defaults.
 */
export const getSettings = async (
  db: createNano.DocumentScope<unknown>,
): Promise<SettingsDocType | null> => {
  try {
    const doc = await retryFn(() => db.get("settings"))
    return doc as SettingsDocType
  } catch (error) {
    if (isCouchNotFound(error)) return null

    throw error
  }
}

export const FIND_PAGE_SIZE = 1000

type MangoQueryWithoutPaging = Omit<
  createNano.MangoQuery,
  "limit" | "skip" | "bookmark"
>

/**
 * Yields every document matching `query`, one page at a time. A single
 * `_find` stops at its `limit` (25 when omitted), so each page resumes from
 * the previous page's bookmark until CouchDB returns a short page.
 */
export async function* findPages<D>(
  db: Pick<createNano.DocumentScope<D>, "find">,
  query: MangoQueryWithoutPaging,
) {
  let bookmark: string | undefined
  let isLastPage = false

  while (!isLastPage) {
    const page = await retryFn(() =>
      db.find({ ...query, limit: FIND_PAGE_SIZE, bookmark }),
    )

    yield page.docs

    isLastPage = page.docs.length < FIND_PAGE_SIZE
    bookmark = page.bookmark
  }
}

export async function findAll<D>(
  db: Pick<createNano.DocumentScope<D>, "find">,
  query: MangoQueryWithoutPaging,
) {
  const docs: createNano.MangoResponse<D>["docs"] = []

  for await (const page of findPages(db, query)) {
    docs.push(...page)
  }

  return docs
}

export const find = async <M extends DocType["rx_model"], D extends ModelOf<M>>(
  db: Pick<createNano.DocumentScope<unknown>, "find">,
  rxModel: M,
  query: SafeMangoQuery<D>,
) => {
  const { fields, ...restQuery } = query
  const docs = await findAll(db, {
    ...restQuery,
    // nano's find() expects fields?: string[]; SafeMangoQuery uses (keyof D)[], which is string keys for our doc types
    fields: fields === undefined ? undefined : ([...fields] as string[]),
    selector: { rx_model: rxModel, ...query?.selector },
  })

  // db is untyped; the rx_model selector is what makes these D documents.
  return docs as (createNano.MangoResponse<unknown>["docs"][number] & D)[]
}

type FetchableDocType = DocType | SecretDocType

type DocumentOfModel<M extends FetchableDocType["rx_model"]> =
  createNano.Document & Extract<FetchableDocType, { rx_model: M }>

const isDocumentOfModel = <M extends FetchableDocType["rx_model"]>(
  doc: unknown,
  rxModel: M,
): doc is DocumentOfModel<M> => isRecord(doc) && doc.rx_model === rxModel

/**
 * The documents of `rxModel` among `ids`, in the order of `ids`, read by id:
 * a Mango `$in` on `_id` scans every document. An id of a missing, deleted or
 * other model's document has none.
 */
export const fetchByIds = async <M extends FetchableDocType["rx_model"]>(
  db: Pick<createNano.DocumentScope<unknown>, "fetch">,
  rxModel: M,
  ids: ReadonlyArray<string>,
) => {
  if (ids.length === 0) return []

  const { rows } = await retryFn(() => db.fetch({ keys: [...ids] }))

  return rows.flatMap(function toModelDocument(row) {
    const doc: unknown = "doc" in row ? row.doc : undefined

    return isDocumentOfModel(doc, rxModel) ? [doc] : []
  })
}

/**
 * The document `id` of `rxModel`, or none when it is missing, deleted or of
 * another model. It sends one request and does not retry it.
 */
const getDocumentOfModel = async <M extends FetchableDocType["rx_model"]>(
  db: Pick<createNano.DocumentScope<unknown>, "get">,
  rxModel: M,
  id: string,
) => {
  try {
    const doc = await db.get(id)

    return isDocumentOfModel(doc, rxModel) ? doc : undefined
  } catch (error) {
    if (isCouchNotFound(error)) return undefined

    throw error
  }
}

export const createBook = async (
  db: createNano.DocumentScope<unknown>,
  data: Partial<InsertAbleBookDocType> = {},
) => {
  const insertData: InsertAbleBookDocType = {
    ...createBookDefaults(),
    rx_model: "book",
    rxdbMeta: { lwt: Date.now() },
    ...data,
  }

  return insert(db, "book", { ...insertData, ...data })
}

/**
 * Adds to the book the tags of `tagIds` that CouchDB holds as live, and
 * resolves with their ids as `appliedTagIds`. A library sync can still hold
 * the id of a tag the user deleted.
 *
 * It writes the book only. The caller adds the book to the tags.
 */
export const addTagsToBookIfNotExist = async (
  db: createNano.DocumentScope<unknown>,
  bookId: string,
  tagIds: readonly string[],
) => {
  const { liveIds } = await fetchDocumentStates(db, tagIds)
  const appliedTagIds = tagIds.filter((tagId) => liveIds.has(tagId))

  if (appliedTagIds.length === 0) {
    return { appliedTagIds, bookUpdated: null }
  }

  const bookUpdated = await atomicUpdate(db, "book", bookId, (old) => {
    const tags = appliedTagIds.every((tagId) => old.tags.includes(tagId))
      ? old.tags
      : [
          ...old.tags.filter((tag) => !appliedTagIds.includes(tag)),
          ...appliedTagIds,
        ]

    return {
      ...old,
      tags,
    }
  })

  return { appliedTagIds, bookUpdated }
}

export type BookListDb = Pick<
  createNano.DocumentScope<unknown>,
  "get" | "insert"
>

type BooksAddedToList<List> = {
  list: List | undefined
  addedBookIds: string[]
}

/**
 * Adds `bookIds` to the end of the `books` of a collection or a tag, in one
 * write. Resolves with the list it read, and with the ids it added: none when
 * the list holds them all already, or when the collection or tag is missing or
 * deleted.
 */
export function addBooksToList(
  db: BookListDb,
  rxModel: "obokucollection",
  listId: string,
  bookIds: ReadonlyArray<string>,
): Promise<BooksAddedToList<CollectionDocType>>
export function addBooksToList(
  db: BookListDb,
  rxModel: "obokucollection" | "tag",
  listId: string,
  bookIds: ReadonlyArray<string>,
): Promise<BooksAddedToList<CollectionDocType | TagsDocType>>
export function addBooksToList(
  db: BookListDb,
  rxModel: "obokucollection" | "tag",
  listId: string,
  bookIds: ReadonlyArray<string>,
): Promise<BooksAddedToList<CollectionDocType | TagsDocType>> {
  return retryFn(async function addMissingBooksToList() {
    const list = await getDocumentOfModel(db, rxModel, listId)

    if (!list) return { list, addedBookIds: [] }

    const listedBookIds = new Set(list.books)
    const addedBookIds = [...new Set(bookIds)].filter(
      (bookId) => !listedBookIds.has(bookId),
    )

    if (addedBookIds.length > 0) {
      const listWithAddedBooks = {
        ...list,
        books: [...list.books, ...addedBookIds],
      }

      await db.insert(listWithAddedBooks)
    }

    return { list, addedBookIds }
  })
}

export const getOrCreateTagFromName = (
  db: createNano.DocumentScope<unknown>,
  name: string,
) => {
  return retryFn(async () => {
    const existingTag = await findOne("tag", { selector: { name } }, { db })

    if (existingTag) {
      return { id: existingTag._id, created: false }
    }

    const insertedTag = await insert(db, "tag", {
      isProtected: false,
      books: [],
      name,
      createdAt: new Date().toISOString(),
      modifiedAt: null,
      rxdbMeta: {
        lwt: Date.now(),
      },
    })

    return { id: insertedTag.id, created: true }
  })
}

export const addLinkToBookIfNotExist = async (
  db: createNano.DocumentScope<unknown>,
  bookId: string,
  linkId: string,
) => {
  const [bookUpdate, linkUpdate] = await waitForAll([
    atomicUpdate(db, "book", bookId, (old) => {
      const links = old.links.find((id) => id === linkId)
        ? old.links
        : [...old.links.filter((id) => id !== linkId), linkId]

      return {
        ...old,
        links,
      }
    }),
    atomicUpdate(db, "link", linkId, (old) => ({
      ...old,
      book: bookId,
    })),
  ])

  return bookUpdate || linkUpdate
}

export const retryFn = async <T>(fn: () => Promise<T>, retry = 100) => {
  let currentRetry = retry

  const retryable = async (): Promise<T> => {
    try {
      return await fn()
    } catch (e) {
      const isConnectionError =
        e instanceof Error && e.message === "error happened in your connection"
      const isRetryableStatus =
        isCouchConflict(e) || (isCouchRequestError(e) && e.statusCode >= 500)

      if ((isConnectionError || isRetryableStatus) && currentRetry > 0) {
        await waitForRandomTime(1, 200)
        currentRetry--
        return await retryable()
      }
      throw e
    }
  }

  return await retryable()
}
