import type { SynologyRequestSession } from "../synology/dsmRequests.js"
import { toSynologyAnswerFile } from "../synology/toSynologyAnswerFile.js"
import {
  downloadSynologyFileStationStream,
  getSynologyFileStationItemMetadata,
} from "./client.js"

/**
 * Streams the file at `path` from the NAS of `session`. The stream fails past
 * the length the download states, or else the size the item states.
 *
 * @throws the `RemoteRequestError` of a failed request, a
 * `NonPublicAddressError` for an address that oboku refuses, and
 * `FileSizeUnstatedError` when the NAS states no size.
 */
export const streamSynologyFileStationFile = async ({
  path,
  session,
}: {
  path: string
  session: SynologyRequestSession
}) =>
  toSynologyAnswerFile({
    download: await downloadSynologyFileStationStream({ path, session }),
    readStatedSize: async function readItemSize(signal) {
      const item = await getSynologyFileStationItemMetadata({
        path,
        session,
        signal,
      })

      return item.size
    },
  })
