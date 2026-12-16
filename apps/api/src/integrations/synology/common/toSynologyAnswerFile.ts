import { once } from "node:events"
import type { Readable } from "node:stream"
import type { AnswerHeaders } from "../../../http/userAddressRequest.js"
import { CONNECTOR_READ_DEADLINE_MS } from "../../plugins/connectorHelpers.js"
import { toAnswerFile, toStatedLength } from "../../plugins/sourceFile.js"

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
 * The file of a DSM download. The stream fails past the length the download
 * states, or else the size that `readStatedSize` reads from the NAS.
 *
 * @throws the error of `readStatedSize`, and `FileSizeUnstatedError` when the
 * NAS states no size.
 */
export const toSynologyAnswerFile = async ({
  download: { stream, headers },
  readStatedSize,
}: {
  download: { stream: Readable; headers: AnswerHeaders }
  readStatedSize: (signal: AbortSignal) => Promise<number | undefined>
}) => {
  const isLengthStated = toStatedLength(headers) !== undefined

  if (isLengthStated) return toAnswerFile({ stream, headers })

  const statedSize = await readWhileStreamWaits(
    stream,
    readStatedSize(AbortSignal.timeout(CONNECTOR_READ_DEADLINE_MS)),
  ).catch(function destroyDownload(error: unknown): never {
    stream.destroy()

    throw error
  })

  return toAnswerFile({ stream, headers, statedSize })
}
