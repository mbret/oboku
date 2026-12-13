import { CONNECTOR_READ_DEADLINE_MS } from "../plugins/connectorHelpers.js"
import { toAnswerFile, toStatedLength } from "../plugins/sourceFile.js"
import {
  downloadSynologyDriveStream,
  getSynologyDriveItemMetadata,
  type SynologyDriveRequestSession,
} from "./client.js"

/**
 * Streams the file `fileId` from the NAS of `session`. The stream fails past
 * the length the download states, or else the size the item states.
 *
 * @throws the `RemoteRequestError` of a failed request, a
 * `NonPublicAddressError` for an address that oboku refuses, and
 * `FileSizeUnstatedError` when the NAS states no size.
 */
export const streamSynologyDriveFile = async ({
  fileId,
  session,
}: {
  fileId: string
  session: SynologyDriveRequestSession
}) => {
  const { stream, headers } = await downloadSynologyDriveStream({
    fileId,
    session,
  })

  const isLengthStated = toStatedLength(headers) !== undefined

  if (isLengthStated) return toAnswerFile({ stream, headers })

  const item = await getSynologyDriveItemMetadata({
    fileId,
    session,
    signal: AbortSignal.timeout(CONNECTOR_READ_DEADLINE_MS),
  }).catch(function destroyDownload(error: unknown): never {
    stream.destroy()

    throw error
  })

  return toAnswerFile({ stream, headers, statedSize: item.size })
}
