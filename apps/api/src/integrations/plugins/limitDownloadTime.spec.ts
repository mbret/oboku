import { once } from "node:events"
import { PassThrough, Readable } from "node:stream"
import { describe, expect, it } from "vitest"
import { limitDownloadTime } from "./limitDownloadTime.js"

const createEndlessFile = () =>
  new Readable({
    read() {
      this.push(Buffer.alloc(1024))
    },
  })

describe("limitDownloadTime", () => {
  it("ends a file that its source still sends once the deadline aborts, even when nothing reads it", async () => {
    const endlessFile = createEndlessFile()
    const deadline = new AbortController()
    const pastDeadline = new DOMException("too late", "TimeoutError")
    const unreadFile = limitDownloadTime(endlessFile, {
      maxIdleMs: 60_000,
      deadline: deadline.signal,
    })
    const unreadFileFailed = once(unreadFile, "error")

    deadline.abort(pastDeadline)

    await expect(unreadFileFailed).resolves.toEqual([pastDeadline])
    expect(endlessFile.destroyed).toBe(true)
  })

  it("ends a source that sends nothing as soon as its reader gives up", async () => {
    const silentFile = new PassThrough()
    const abandonedFile = limitDownloadTime(silentFile, {
      maxIdleMs: 60_000,
      deadline: new AbortController().signal,
    })
    const abandonedFileClosed = once(abandonedFile, "close")

    abandonedFile.destroy()

    await abandonedFileClosed
    expect(silentFile.destroyed).toBe(true)
  })
})
