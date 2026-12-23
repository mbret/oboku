import { skipToken } from "@tanstack/react-query"
import { useLiveQuery$ } from "reactjrx"
import { combineLatest, EMPTY, map, switchMap } from "rxjs"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
} from "../queries/queryClient"
import type { Database } from "../rxdb"
import { useDatabase } from "../rxdb/RxDbProvider"
import { runningReplicationsSignal } from "../rxdb/replication/states"
import {
  observeStoredDownloads,
  selectStoredBookIds,
} from "./useStoredDownloads"

/**
 * Emits each time the books of `db` are in sync with the server. RxDB's
 * `awaitInSync` and `awaitInitialReplication` also resolve when the
 * replication is paused before the server sent every book, so the wait ends
 * without a value once the replication stops running.
 */
const observeBooksInSync = (db: Database) =>
  runningReplicationsSignal.pipe(
    map(function toBookReplication(replications) {
      return replications.get(db.book.name)
    }),
    switchMap(function awaitBooksInSync(replication) {
      const isReplicationOfThisDatabase = replication?.collection === db.book

      return isReplicationOfThisDatabase ? replication.awaitInSync() : EMPTY
    }),
  )

/**
 * The ids of the files stored on the device that no book of the library has,
 * protected books included. There is no data until the books are in sync with
 * the server, so none while the device is offline from the start: a file can
 * be the only copy of a book that the device has not received yet.
 */
export const useStoredFilesWithoutBook = () => {
  const { db } = useDatabase()

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "storedFilesWithoutBook"),
    queryFn: db
      ? function observeStoredFilesWithoutBook() {
          return observeBooksInSync(db).pipe(
            switchMap(function observeFilesAndBooks() {
              return combineLatest([observeStoredDownloads(), db.book.find().$])
            }),
            map(function toIdsWithoutBook([storedDownloads, books]) {
              const storedIds = new Set(selectStoredBookIds(storedDownloads))
              const bookIds = new Set(books.map(({ _id }) => _id))

              return [...storedIds.difference(bookIds)]
            }),
          )
        }
      : skipToken,
  })
}
