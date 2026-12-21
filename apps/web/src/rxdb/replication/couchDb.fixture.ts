import type { FetchCouch } from "../../http/useFetchCouch"
import type { Database } from "../databases.shared"
import { replicateCouchDBCollection } from "./replicateCouchDBCollection"

const HOST = "http://couchdb.test"
const DB_NAME = "userdb-test"

const NO_NEW_CHANGE = new Promise<never>(() => {})

type CouchDoc = {
  _id: string
  _rev?: string
  _deleted?: boolean
  [field: string]: unknown
}

type StoredDoc = CouchDoc & { _rev: string }

type Change = { sequence: number; doc: StoredDoc }

const toGeneration = (doc: StoredDoc | undefined) =>
  doc ? Number.parseInt(doc._rev, 10) : 0

/**
 * A CouchDB database in memory. As CouchDB does, it refuses a write to a live
 * document without its current `_rev`, and any write to a deleted document
 * except a live version without a `_rev`.
 */
export const createCouchDb = () => {
  const changes = new Map<string, Change>()
  let lastSequence = 0

  const store = ({ _deleted, ...content }: CouchDoc) => {
    const doc: CouchDoc = _deleted ? { ...content, _deleted } : content
    const current = changes.get(doc._id)?.doc
    const isWriteAllowed = current?._deleted
      ? !doc._rev && !doc._deleted
      : current?._rev === doc._rev

    if (!isWriteAllowed) return { id: doc._id, error: "conflict" }

    lastSequence += 1

    const _rev = `${toGeneration(current) + 1}-${lastSequence}`

    changes.delete(doc._id)
    changes.set(doc._id, {
      sequence: lastSequence,
      doc: { ...structuredClone(doc), _rev },
    })

    return { id: doc._id, ok: true, rev: _rev }
  }

  const listChanges = (params: URLSearchParams, rxModel: string) => {
    const since = Number(params.get("since"))
    const limit = Number(params.get("limit"))
    const results = Array.from(changes.values())
      .filter(
        ({ sequence, doc }) => sequence > since && doc.rx_model === rxModel,
      )
      .slice(0, limit)

    return {
      results: results.map(({ sequence, doc }) => ({
        id: doc._id,
        seq: sequence,
        changes: [{ rev: doc._rev }],
        doc,
        ...(doc._deleted && { deleted: true }),
      })),
      last_seq:
        results.length === limit ? results.at(-1)?.sequence : lastSequence,
    }
  }

  const listDocs = (keys: string[]) => ({
    rows: keys.map(function toRow(key) {
      const doc = changes.get(key)?.doc

      if (!doc) return { key, error: "not_found" }

      return doc._deleted
        ? { id: key, key, value: { rev: doc._rev, deleted: true }, doc: null }
        : { id: key, key, value: { rev: doc._rev }, doc }
    }),
  })

  const answer = (url: URL, body: string) => {
    const endpoint = url.pathname.split("/").at(-1)

    switch (endpoint) {
      case "_changes":
        if (url.searchParams.get("feed") === "longpoll") return NO_NEW_CHANGE
        return listChanges(url.searchParams, JSON.parse(body).selector.rx_model)
      case "_all_docs":
        return listDocs(
          JSON.parse(url.searchParams.get("keys") ?? "null") ??
            JSON.parse(body).keys,
        )
      case "_bulk_docs":
        return JSON.parse(body).docs.map(store)
      default:
        throw new Error(`CouchDB has no ${endpoint} here`)
    }
  }

  const fetchCouch: FetchCouch = async ({ input, config }) => {
    const data = await answer(
      new URL(String(input)),
      String(config.body ?? "{}"),
    )

    return {
      response: Response.json(data),
      data,
      status: 200,
      statusText: "OK",
      headers: {},
      config: { ...config, input },
    }
  }

  const getStored = (id: string) => {
    const doc = changes.get(id)?.doc

    if (!doc) throw new Error(`CouchDB has no document ${id}`)

    return doc
  }

  return {
    fetchCouch,
    createDoc: (doc: CouchDoc) => {
      store(doc)
    },
    getDoc: (id: string): CouchDoc => getStored(id),
    patchDoc: (id: string, patch: Record<string, unknown>) => {
      store({ ...getStored(id), ...patch })
    },
    deleteDoc: (id: string) => {
      store({ ...getStored(id), _deleted: true })
    },
  }
}

export type CouchDb = ReturnType<typeof createCouchDb>

type ReplicatedCollection = Exclude<
  keyof Database["collections"],
  "koreaderpush"
>

export const syncOnceWithCouchDb = async (
  database: Database,
  collectionName: ReplicatedCollection,
  { fetchCouch }: CouchDb,
) => {
  const replication = replicateCouchDBCollection({
    collection: database[collectionName],
    dbName: DB_NAME,
    host: HOST,
    autoStart: true,
    cancelSignal: new AbortController().signal,
    fetchCouch,
  })

  await replication.awaitInitialReplication()
  await replication.cancel()
}
