import { addAbortListener } from "node:events"
import { PassThrough, pipeline } from "node:stream"
import { failOnceSourceStalls } from "./failOnceSourceStalls.js"
import { toReadable } from "./sourceFile.js"

/**
 * Passes `file` on until a limit ends it. It fails with `SourceStalledError`
 * once the source stalls for `maxIdleMs`, and with the reason of `deadline`
 * once that aborts. The time a slow reader takes counts towards `deadline`
 * only. `file` is destroyed as soon as the returned stream closes.
 */
export const limitDownloadTime = (
  file: NodeJS.ReadableStream,
  { maxIdleMs, deadline }: { maxIdleMs: number; deadline: AbortSignal },
) => {
  const source = toReadable(file)
  const limitedFile = new PassThrough()
  const deadlineListener = addAbortListener(
    deadline,
    function failPastDeadline() {
      limitedFile.destroy(deadline.reason)
    },
  )

  // `pipeline` alone keeps the source open until its next part when the reader
  // gives up: it cannot interrupt a generator that waits for a part.
  limitedFile.once("close", function endSource() {
    deadlineListener[Symbol.dispose]()
    source.destroy()
  })

  return pipeline(
    source,
    function failOnceStalled(parts: AsyncIterable<Buffer>) {
      return failOnceSourceStalls(parts, maxIdleMs)
    },
    limitedFile,
    function leaveErrorsToTheLimitedFile() {},
  )
}
