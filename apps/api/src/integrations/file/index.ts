import { type SourcePlugin, MODIFIED_AT_UNSUPPORTED } from "../plugins/types.js"
import { NO_ERROR_CODES } from "../plugins/sourceErrorCodes.js"
import { findNoMovedLinks, sourceItemIdentity } from "../plugins/helpers.js"
import { getFileLinkData, PLUGIN_FILE_TYPE } from "@oboku/shared"

export const sourcePlugin: SourcePlugin<"file"> = {
  type: PLUGIN_FILE_TYPE,
  errorCodes: NO_ERROR_CODES,
  ...sourceItemIdentity(PLUGIN_FILE_TYPE),
  getFolderMetadata: async ({ link }) => {
    const { filename = "" } = getFileLinkData(link.data ?? {}) ?? {}

    return {
      name: filename as string,
    }
  },
  getFileMetadata: async ({ link }) => {
    const { filename = "" } = getFileLinkData(link.data ?? {}) ?? {}

    return {
      name: filename as string,
      canDownload: false,
      modifiedAt: MODIFIED_AT_UNSUPPORTED,
      bookMetadata: {
        title: filename as string,
      },
    }
  },
  download: async () => {
    throw new Error("file plugin does not support download")
  },
  findMovedLinks: findNoMovedLinks,
  sync: async () => {
    throw new Error("file plugin does not support sync")
  },
}
