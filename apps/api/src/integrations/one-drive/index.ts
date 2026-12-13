import {
  getDataFromLibrarySync,
  PLUGIN_ONE_DRIVE_TYPE,
  itemIdentityFields,
} from "@oboku/shared"
import { findNoMovedLinks, toSourceIdentity } from "../plugins/helpers.js"
import { type SourcePlugin, MODIFIED_AT_UNSUPPORTED } from "../plugins/types.js"
import { ACCOUNT_SOURCE_ERROR_CODES } from "../plugins/sourceErrorCodes.js"
import { downloadOneDriveDriveItem, getOneDriveDriveItem } from "./graph.js"
import { getSynchronizeAbleLibrarySyncFromItems } from "./sync.js"

export const sourcePlugin: SourcePlugin<"one-drive"> = {
  type: PLUGIN_ONE_DRIVE_TYPE,
  errorCodes: ACCOUNT_SOURCE_ERROR_CODES,
  toLinkIdentity: (item) =>
    toSourceIdentity({
      type: PLUGIN_ONE_DRIVE_TYPE,
      data: itemIdentityFields["one-drive"](item.linkData),
    }),
  toShelfIdentity: (item) =>
    toSourceIdentity({
      type: PLUGIN_ONE_DRIVE_TYPE,
      data: itemIdentityFields["one-drive"](item.linkData),
    }),
  getFolderMetadata: async ({ link, providerCredentials }) => {
    const item = await getOneDriveDriveItem({
      accessToken: providerCredentials.accessToken,
      driveId: link.data.driveId,
      fileId: link.data.fileId,
    })

    return {
      name: item.name ?? "",
      modifiedAt: item.lastModifiedDateTime || undefined,
    }
  },
  getFileMetadata: async ({ link, providerCredentials }) => {
    const item = await getOneDriveDriveItem({
      accessToken: providerCredentials.accessToken,
      driveId: link.data.driveId,
      fileId: link.data.fileId,
    })

    return {
      name: item.name ?? "",
      contentType: item.file?.mimeType || undefined,
      modifiedAt: item.lastModifiedDateTime || MODIFIED_AT_UNSUPPORTED,
      canDownload: !!item["@microsoft.graph.downloadUrl"],
      bookMetadata: {
        size: item.size?.toString(),
        contentType: item.file?.mimeType || undefined,
      },
    }
  },
  download: async (link, providerCredentials) => {
    const { stream } = await downloadOneDriveDriveItem({
      accessToken: providerCredentials.accessToken,
      driveId: link.data.driveId,
      fileId: link.data.fileId,
    })

    return {
      stream,
    }
  },
  findMovedLinks: findNoMovedLinks,
  sync: async ({ librarySync, providerCredentials }) => {
    const { items = [] } =
      getDataFromLibrarySync<"one-drive">(librarySync) ?? {}

    return getSynchronizeAbleLibrarySyncFromItems({
      accessToken: providerCredentials.accessToken,
      items,
    })
  },
}
