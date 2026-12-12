import { getFileNameFromUrl, itemIdentityFields } from "@oboku/shared"
import { type SourcePlugin, MODIFIED_AT_UNSUPPORTED } from "../plugins/types.js"
import { findNoMovedLinks, toSourceIdentity } from "../plugins/helpers.js"
import { getFromWebAddress } from "./client.js"

const URI_TYPE = "URI"

const extractNameFromUrl = (url: string) => getFileNameFromUrl(url) ?? "unknown"

function resolveUrl(link: { data: { url: string } }): string {
  const { url } = link.data

  if (!url) {
    throw new Error("URI link is missing url")
  }

  return url
}

export const sourcePlugin: SourcePlugin<"URI"> = {
  type: URI_TYPE,
  toLinkIdentity: (item) =>
    toSourceIdentity({
      type: URI_TYPE,
      data: itemIdentityFields.URI(item.linkData),
    }),
  toShelfIdentity: (item) =>
    toSourceIdentity({
      type: URI_TYPE,
      data: itemIdentityFields.URI(item.linkData),
    }),
  getFolderMetadata: async ({ link }) => {
    const url = resolveUrl(link)

    return { name: extractNameFromUrl(url) }
  },
  getFileMetadata: async ({ link }) => {
    const url = resolveUrl(link)

    return {
      name: extractNameFromUrl(url),
      canDownload: true,
      modifiedAt: MODIFIED_AT_UNSUPPORTED,
    }
  },
  download: async (link) => {
    const url = resolveUrl(link)
    const { allowSelfSigned } = link.data

    const { stream } = await getFromWebAddress({ url, allowSelfSigned })

    return { stream }
  },
  findMovedLinks: findNoMovedLinks,
  sync: async () => ({ items: [], name: "" }),
}
