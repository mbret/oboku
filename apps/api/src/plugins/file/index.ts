import { type SourcePlugin, MODIFIED_AT_UNSUPPORTED } from "../types.js"
import { findNoMovedLinks, toSourceIdentity } from "../helpers.js"
import { getFileLinkData, PLUGIN_FILE_TYPE } from "@oboku/shared"

export const sourcePlugin: SourcePlugin<"file"> = {
  type: PLUGIN_FILE_TYPE,
  toLinkIdentity: (item) =>
    toSourceIdentity({
      type: PLUGIN_FILE_TYPE,
      data: { filename: item.linkData.filename },
    }),
  toCollectionIdentity: (item) =>
    toSourceIdentity({
      type: PLUGIN_FILE_TYPE,
      data: { filename: item.linkData.filename },
    }),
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
