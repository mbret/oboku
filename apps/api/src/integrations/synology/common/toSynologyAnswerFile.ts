import type { Readable } from "node:stream"
import type { AnswerHeaders } from "../../../http/userAddressRequest.js"
import { readSizeWhenLengthUnstated } from "../../plugins/readSizeWhenLengthUnstated.js"
import { toAnswerFile, toStatedLength } from "../../plugins/sourceFile.js"

/**
 * The file of a DSM download. The stream fails past the length the download
 * states, or else the size that `readStatedSize` reads from the NAS.
 *
 * @throws the errors of `readSizeWhenLengthUnstated`, and
 * `FileSizeUnstatedError` when the NAS states no size.
 */
export const toSynologyAnswerFile = async ({
  download: { stream, headers },
  readStatedSize,
}: {
  download: { stream: Readable; headers: AnswerHeaders }
  readStatedSize: (signal: AbortSignal) => Promise<number | undefined>
}) =>
  toAnswerFile({
    stream,
    headers,
    statedSize: await readSizeWhenLengthUnstated({
      stream,
      length: toStatedLength(headers),
      readStatedSize,
    }),
  })
