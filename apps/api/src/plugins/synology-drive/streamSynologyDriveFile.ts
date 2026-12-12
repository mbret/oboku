import type { SynologyDriveConnectorDocType } from "@oboku/shared"
import { create as createContentDisposition } from "content-disposition"
import { toAnswerFile } from "../sourceFile.js"
import {
  downloadSynologyDriveStream,
  getSynologyDriveItemMetadata,
  getSynologyDriveSession,
} from "./client.js"

/**
 * Streams a file from the NAS `connector` names, signed in with `password`,
 * named after the file on the NAS, as the app names a file it downloads from
 * the NAS itself. The stream fails past the length the download states, or
 * else the size the file's metadata states: the NAS is the user's, and could
 * state less than it sends.
 *
 * @throws the `RemoteRequestError` of a failed request, a
 * `NonPublicAddressError` for an address that oboku refuses, and the errors
 * of `toAnswerFile`.
 */
export const streamSynologyDriveFile = async ({
  connector,
  password,
  fileId,
}: {
  connector: SynologyDriveConnectorDocType
  password: string
  fileId: string
}) => {
  const session = await getSynologyDriveSession({
    connector,
    providerCredentials: { password },
  })
  const { name, size } = await getSynologyDriveItemMetadata({
    fileId,
    session,
  })
  const { stream, headers } = await downloadSynologyDriveStream({
    fileId,
    session,
  })
  const file = toAnswerFile({ stream, headers, statedSize: size })

  return {
    ...file,
    headers: {
      ...file.headers,
      "Content-Disposition": createContentDisposition(name),
    },
  }
}
