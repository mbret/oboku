/**
 * 401 credentials error
 * [{"domain":"global","reason":"authError","message":"Invalid Credentials","locationType":"header","location":"Authorization"}]
 */
import { authorize } from "./helpers.js"
import { google } from "googleapis"
import { getDataFromLibrarySync, itemIdentityFields } from "@oboku/shared"
import { type SourcePlugin, MODIFIED_AT_UNSUPPORTED } from "../plugins/types.js"
import { ACCOUNT_SOURCE_ERROR_CODES } from "../plugins/sourceErrorCodes.js"
import { findNoMovedLinks, toSourceIdentity } from "../plugins/helpers.js"
import { getSynchronizeAbleLibrarySyncFromItems } from "./sync.js"
import { GoogleIntegrationModule } from "./google-integration.module.js"
import { toDecodedContentLength } from "../../http/contentLength.js"
import { throwDriveFailure } from "../../http/googleApiFailure.js"

const DRIVE_TYPE = "DRIVE"

export const sourcePlugin: SourcePlugin<"DRIVE"> = {
  type: DRIVE_TYPE,
  errorCodes: ACCOUNT_SOURCE_ERROR_CODES,
  integrationModule: GoogleIntegrationModule,
  toLinkIdentity: (item) =>
    toSourceIdentity({
      type: DRIVE_TYPE,
      data: itemIdentityFields.DRIVE(item.linkData),
    }),
  toShelfIdentity: (item) =>
    toSourceIdentity({
      type: DRIVE_TYPE,
      data: itemIdentityFields.DRIVE(item.linkData),
    }),
  getFolderMetadata: async ({ link, providerCredentials }) => {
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
            fields: "size, name, modifiedTime",
          },
          { responseType: "json" },
        )
        .catch(throwDriveFailure)
    ).data

    return {
      name: metadata.name ?? "",
      modifiedAt: metadata.modifiedTime || undefined,
    }
  },
  getFileMetadata: async ({ link, providerCredentials }) => {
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
  },
  download: async (link, providerCredentials) => {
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
  },
  findMovedLinks: findNoMovedLinks,
  sync: async (ctx) => {
    const { items = [] } =
      getDataFromLibrarySync<"DRIVE">(ctx.librarySync) ?? {}

    const auth = await authorize({
      credentials: ctx.providerCredentials,
    })

    const drive = google.drive({
      version: "v3",
      auth,
    })

    return getSynchronizeAbleLibrarySyncFromItems({
      items,
      drive,
    })
  },
}
