import {
  getFileNameFromUrl,
  itemIdentityFields,
  ObokuErrorCode,
} from "@oboku/shared"
import { type SourcePlugin, MODIFIED_AT_UNSUPPORTED } from "../plugins/types.js"
import {
  CONNECTOR_ERROR_CODES,
  type ErrorCodesByKind,
} from "../plugins/sourceErrorCodes.js"
import { findNoMovedLinks, toSourceIdentity } from "../plugins/helpers.js"
import { getFromWebAddress } from "./client.js"
import { streamUriFile } from "./streamUriFile.js"

const URI_TYPE = "URI"

const extractNameFromUrl = (url: string) => getFileNameFromUrl(url) ?? "unknown"

function resolveUrl(link: { data: { url: string } }): string {
  const { url } = link.data

  if (!url) {
    throw new Error("URI link is missing url")
  }

  return url
}

/** A web address takes no login, so a refusal counts as any other error of its server. */
const WEB_ADDRESS_ERROR_CODES: ErrorCodesByKind = {
  ...CONNECTOR_ERROR_CODES,
  refused: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
}

export const sourcePlugin: SourcePlugin<"URI"> = {
  type: URI_TYPE,
  errorCodes: WEB_ADDRESS_ERROR_CODES,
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
  streamProxiedFile: ({ link }) => streamUriFile(link.data),
}
