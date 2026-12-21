// Workaround for RxDB's CouchDB push, still needed in RxDB 17.7.2. The push
// takes a deleted document, which `_all_docs` lists with `doc: null`, for one
// that CouchDB never had. It writes over the deletion without calling the
// conflict handler.
// https://github.com/pubkey/rxdb/blob/17.7.2/src/plugins/replication-couchdb/index.ts

type AllDocsRow = {
  id: string
  value?: { deleted?: boolean }
  doc?: Record<string, unknown> | null
}

/**
 * Marks the writes to a deleted document: the push copies the `_rev` it read to
 * its write. CouchDB rejects it as invalid, so it can never be stored.
 */
const REV_OF_DELETED_DOC = "deleted"

const withDeletedDocs = async (allDocsResponse: Response) => {
  const { rows }: { rows: AllDocsRow[] } = await allDocsResponse.json()

  return Response.json({
    rows: rows.map(function fillDeletedDoc(row) {
      if (!row.value?.deleted) return row

      return {
        ...row,
        doc: { _id: row.id, _rev: REV_OF_DELETED_DOC, _deleted: true },
      }
    }),
  })
}

/**
 * The conflict handler has deleted these documents on the device too, so there
 * is nothing left to write. CouchDB would answer with a conflict, which RxDB
 * would push again without end.
 */
const withoutWritesToDeletedDocs = (bulkDocsBody: string) => {
  const { docs }: { docs: { _rev?: string }[] } = JSON.parse(bulkDocsBody)

  return JSON.stringify({
    docs: docs.filter(({ _rev }) => _rev !== REV_OF_DELETED_DOC),
  })
}

/**
 * Makes RxDB's CouchDB push call the conflict handler for a document that
 * CouchDB holds as deleted. The handler must keep it deleted: a deleted id is
 * never used again.
 */
export const reportDeletionsAsConflicts = (
  fetchCouchDb: typeof fetch,
): typeof fetch =>
  async function fetchWithDeletions(input, init) {
    const url = String(input)

    if (url.includes("/_bulk_docs?")) {
      return fetchCouchDb(input, {
        ...init,
        body: withoutWritesToDeletedDocs(String(init?.body)),
      })
    }

    const response = await fetchCouchDb(input, init)

    return url.includes("/_all_docs?") ? withDeletedDocs(response) : response
  }
