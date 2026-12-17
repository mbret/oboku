import { once } from "node:events"
import type { Readable } from "node:stream"
import { CONNECTOR_READ_DEADLINE_MS } from "./connectorHelpers.js"

/**
 * `read`'s result, or the error of `stream` when the stream fails first. An
 * error on a stream with no listener stops the process.
 */
const readWhileStreamWaits = async <T>(stream: Readable, read: Promise<T>) => {
  const stopListening = new AbortController()
  const streamFailure = once(stream, "error", {
    signal: stopListening.signal,
  }).then(function throwStreamError([error]: unknown[]): never {
    throw error
  })

  return Promise.race([read, streamFailure]).finally(
    function stopListeningToStream() {
      stopListening.abort()
    },
  )
}

/**
 * The size that `readStatedSize` reads from the source of the download
 * `stream`, when the download states no `length`. None when it states one:
 * the source is not asked.
 *
 * @throws the error of `readStatedSize`, or of `stream` while the size is
 * read, with `stream` destroyed and the read aborted.
 */
export const readSizeWhenLengthUnstated = async ({
  stream,
  length,
  readStatedSize,
}: {
  stream: Readable
  length: number | undefined
  readStatedSize: (signal: AbortSignal) => Promise<number | undefined>
}) => {
  const isLengthStated = length !== undefined

  if (isLengthStated) return undefined

  const stopReading = new AbortController()

  return readWhileStreamWaits(
    stream,
    readStatedSize(
      AbortSignal.any([
        AbortSignal.timeout(CONNECTOR_READ_DEADLINE_MS),
        stopReading.signal,
      ]),
    ),
  ).catch(function stopDownloadAndRead(error: unknown): never {
    stream.destroy()
    stopReading.abort()

    throw error
  })
}
