import { type BookDocType, createBookDefaults } from "@oboku/shared"
import { renderHook } from "@testing-library/react"
import { SIGNAL_RESET } from "reactjrx"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"
import type { FetchCouch } from "../http/useFetchCouch"
import type { Database } from "../rxdb"
import { openAppTestDatabase } from "../rxdb/appDatabase.fixture"
import { dexieDb } from "../rxdb/dexie"
import { replicateCouchDBCollection } from "../rxdb/replication/replicateCouchDBCollection"
import {
  type ReplicationState,
  runningReplicationsSignal,
} from "../rxdb/replication/states"
import { useStoredFilesWithoutBook } from "./useStoredFilesWithoutBook"

const NO_NEW_CHANGE = new Promise<never>(() => {})

function storeFile(id: string) {
  return dexieDb.downloads.put({
    id,
    data: new Blob(["book"]),
    filename: `${id}.epub`,
  })
}

function createReplicationWithServerBook(
  database: Database,
  {
    book,
    awaitAnswer = async () => {},
  }: { book: Partial<BookDocType>; awaitAnswer?: () => Promise<void> },
) {
  const doc = {
    ...createBookDefaults(),
    _rev: "1-book",
    rx_model: "book",
    ...book,
  }
  const fetchCouch = async ({ input }: Parameters<FetchCouch>[0]) => {
    const { searchParams } = new URL(String(input))

    if (searchParams.get("feed") === "longpoll") return NO_NEW_CHANGE

    await awaitAnswer()

    const isBookSent = searchParams.get("since") === "1"

    return {
      response: Response.json({
        results: isBookSent ? [] : [{ id: doc._id, seq: 1, doc }],
        last_seq: 1,
      }),
    }
  }
  const replication = replicateCouchDBCollection({
    collection: database.book,
    dbName: "userdb-test",
    host: "http://couchdb.test",
    live: true,
    cancelSignal: new AbortController().signal,
    // test double: the replication only reads the response
    fetchCouch: fetchCouch as FetchCouch,
  })

  onTestFinished(async function cancelReplication() {
    await replication.cancel()
  })

  return {
    replication,
    run: () => {
      replication.start()
      runningReplicationsSignal.update(new Map([["book", replication]]))
    },
    pause: () => {
      replication.pause()
      runningReplicationsSignal.update(SIGNAL_RESET)
    },
  }
}

describe("useStoredFilesWithoutBook", () => {
  afterEach(async function clearFilesAndReplications() {
    runningReplicationsSignal.update(SIGNAL_RESET)
    await dexieDb.downloads.clear()
  })

  it("never gives the file of a book that the server has not sent yet, even when the replication pauses", async () => {
    const { database, wrapper } = await openAppTestDatabase()
    await storeFile("server-book")
    await storeFile("no-book")
    const answerBeforePause = Promise.withResolvers<void>()
    const answerAfterResume = Promise.withResolvers<void>()
    const awaitAnswer = vi
      .fn(async () => {})
      .mockReturnValueOnce(answerBeforePause.promise)
      .mockReturnValueOnce(answerAfterResume.promise)
    const { replication, run, pause } = createReplicationWithServerBook(
      database,
      { book: { _id: "server-book" }, awaitAnswer },
    )
    const recordFilesWithoutBook =
      vi.fn<(fileIds: string[] | undefined) => void>()
    const { unmount } = renderHook(
      function useRecordedFilesWithoutBook() {
        recordFilesWithoutBook(useStoredFilesWithoutBook().data)
      },
      { wrapper },
    )
    onTestFinished(unmount)

    run()
    await vi.waitFor(function expectFirstRequest() {
      expect(awaitAnswer).toHaveBeenCalledTimes(1)
    })
    pause()
    answerBeforePause.resolve()
    await replication.awaitInSync()
    run()
    await vi.waitFor(function expectRequestAfterResume() {
      expect(awaitAnswer).toHaveBeenCalledTimes(2)
    })
    answerAfterResume.resolve()

    await vi.waitFor(function expectFileWithoutBook() {
      expect(recordFilesWithoutBook).toHaveBeenLastCalledWith(["no-book"])
    })
    expect(recordFilesWithoutBook).not.toHaveBeenCalledWith(
      expect.arrayContaining(["server-book"]),
    )
  })

  it("leaves out the file of a protected book while the library is locked", async () => {
    const { database, wrapper } = await openAppTestDatabase()
    const protectedTag = await database.tag.insertSafe({
      name: "private",
      isProtected: true,
      books: [],
      createdAt: new Date().toISOString(),
      modifiedAt: null,
    })
    await storeFile("protected-book")
    await storeFile("no-book")
    createReplicationWithServerBook(database, {
      book: { _id: "protected-book", tags: [protectedTag._id] },
    }).run()

    const { result, unmount } = renderHook(useStoredFilesWithoutBook, {
      wrapper,
    })
    onTestFinished(unmount)

    await vi.waitFor(function expectFileWithoutBook() {
      expect(result.current.data).toEqual(["no-book"])
    })
  })

  it("does not take the replication of a previous database for its own", async () => {
    const { database, wrapper } = await openAppTestDatabase()
    const previousReplication = {
      collection: { name: "book" },
      awaitInSync: vi.fn(async () => true),
    }
    runningReplicationsSignal.update(
      new Map([
        // test double: the hook only asks a replication for its collection and its sync
        ["book", previousReplication as unknown as ReplicationState],
      ]),
    )
    await storeFile("no-book")

    const { result, unmount } = renderHook(useStoredFilesWithoutBook, {
      wrapper,
    })
    onTestFinished(unmount)
    createReplicationWithServerBook(database, {
      book: { _id: "server-book" },
    }).run()

    await vi.waitFor(function expectFileWithoutBook() {
      expect(result.current.data).toEqual(["no-book"])
    })
    expect(previousReplication.awaitInSync).not.toHaveBeenCalled()
  })
})
