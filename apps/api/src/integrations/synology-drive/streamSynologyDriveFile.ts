import type { SynologyRequestSession } from "../plugins/synology/dsmRequests.js"
import { toSynologyAnswerFile } from "../plugins/synology/toSynologyAnswerFile.js"
import {
  downloadSynologyDriveStream,
  getSynologyDriveItemMetadata,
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
  session: SynologyRequestSession
}) =>
  toSynologyAnswerFile({
    download: await downloadSynologyDriveStream({ fileId, session }),
    readStatedSize: async function readItemSize(signal) {
      const item = await getSynologyDriveItemMetadata({
        fileId,
        session,
        signal,
      })

      return item.size
    },
  })
