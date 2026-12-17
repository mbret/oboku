import type { WebdavConnectorDocType } from "@oboku/shared"
import { toByteCount } from "../../http/contentLength.js"
import { readSizeWhenLengthUnstated } from "../plugins/readSizeWhenLengthUnstated.js"
import { limitToExpectedSize, toFileHeaders } from "../plugins/sourceFile.js"
import { createWebdavClient } from "./client.js"
import { downloadFromWebdav, getFileMetadataFromWebdav } from "./operations.js"

/**
 * Streams a file from the server `connector` names, with `password`, with
 * the download's headers that describe it. `size` is the length the server's
 * download states, when uncompressed. The stream fails past `expectedSize`,
 * that length or else the size the file's metadata states, read only when the
 * download states no length. The server is the user's, and could state less
 * than it sends.
 *
 * @throws the `RemoteRequestError` of a failed request, or a
 * `NonPublicAddressError` for an address that oboku refuses, so each caller
 * answers them by its own rules, and `FileSizeUnstatedError` when the server
 * states no size for the file.
 */
export const streamWebdavFile = async ({
  connector,
  password,
  filePath,
}: {
  connector: WebdavConnectorDocType
  password: string
  filePath: string
}) => {
  const client = createWebdavClient({ ...connector, password })
  const { stream, size, headers } = await downloadFromWebdav(client, filePath)
  const statedSize = await readSizeWhenLengthUnstated({
    stream,
    length: size,
    readStatedSize: async function readMetadataSize(signal) {
      const { bookMetadata } = await getFileMetadataFromWebdav(
        client,
        filePath,
        signal,
      )

      return toByteCount(bookMetadata.size)
    },
  })

  return {
    ...limitToExpectedSize({ stream, size, statedSize }),
    headers: toFileHeaders(function readDownloadHeader(name) {
      return headers.get(name) ?? undefined
    }),
  }
}
