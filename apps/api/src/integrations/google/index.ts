/**
 * 401 credentials error
 * [{"domain":"global","reason":"authError","message":"Invalid Credentials","locationType":"header","location":"Authorization"}]
 */
import { authorize } from "./helpers.js"
import { google } from "googleapis"
import { getDataFromLibrarySync, itemIdentityFields } from "@oboku/shared"
import type { SourcePlugin } from "../plugins/types.js"
import { ACCOUNT_SOURCE_ERROR_CODES } from "../plugins/sourceErrorCodes.js"
import { findNoMovedLinks, toSourceIdentity } from "../plugins/helpers.js"
import { getSynchronizeAbleLibrarySyncFromItems } from "./sync.js"
import { GoogleIntegrationModule } from "./google-integration.module.js"
import { downloadDriveFile, readDriveFileMetadata } from "./driveFiles.js"
import { throwDriveFailure } from "./googleApiFailure.js"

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
  getFileMetadata: readDriveFileMetadata,
  download: (link, providerCredentials) =>
    downloadDriveFile({ link, providerCredentials }),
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
