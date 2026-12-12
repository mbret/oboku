import type { DriveApiCredentials, LinkDocTypeForSource } from "@oboku/shared"
import { google } from "googleapis"
import { toDecodedContentLength } from "../../http/contentLength.js"
import { MODIFIED_AT_UNSUPPORTED, type SourcePlugin } from "../plugins/types.js"
import { throwDriveFailure } from "./googleApiFailure.js"
import { authorize } from "./helpers.js"

export const readDriveFileMetadata: SourcePlugin<"DRIVE">["getFileMetadata"] =
  async ({ link, providerCredentials }) => {
    const auth = await authorize({ credentials: providerCredentials })
    const drive = google.drive({
      version: "v3",
      auth,
    })

    const metadata = (
      await drive.files
        .get(
          {
            fileId: link.data.fileId,
            fields: "size, name, mimeType, modifiedTime",
          },
          { responseType: "json" },
        )
        .catch(throwDriveFailure)
    ).data

    return {
      name: metadata.name ?? "",
      contentType: metadata.mimeType || undefined,
      modifiedAt: metadata.modifiedTime || MODIFIED_AT_UNSUPPORTED,
      canDownload: true,
      bookMetadata: {
        size: metadata.size || undefined,
        contentType: metadata.mimeType || undefined,
      },
    }
  }

export const downloadDriveFile = async ({
  link,
  providerCredentials,
}: {
  link: LinkDocTypeForSource<"DRIVE">
  providerCredentials: DriveApiCredentials
}) => {
  const auth = await authorize({ credentials: providerCredentials })

  const drive = google.drive({
    version: "v3",
    auth,
  })

  const response = await drive.files
    .get(
      {
        fileId: link.data.fileId,
        alt: "media",
      },
      { responseType: "stream" },
    )
    .catch(throwDriveFailure)

  return {
    stream: response.data,
    size: toDecodedContentLength(response.headers),
  }
}
