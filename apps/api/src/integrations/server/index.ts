import {
  getDataFromLibrarySync,
  ObokuErrorCode,
  PLUGIN_SERVER_TYPE,
  itemIdentityFields,
} from "@oboku/shared"
import type { SourcePlugin, PluginMetadataParams } from "../plugins/types.js"
import { type ErrorCodesByKind } from "../plugins/sourceErrorCodes.js"
import { createClient, type WebDAVClient } from "webdav"
import { findConnector } from "../plugins/connectorHelpers.js"
import {
  getFileMetadataFromWebdav,
  getFolderMetadataFromWebdav,
  downloadFromWebdav,
  walkDirectoryContents,
  withoutFileFacts,
} from "../webdav/operations.js"
import { findNoMovedLinks, toConnectorIdentity } from "../plugins/helpers.js"

async function createServerWebdavClient(
  db: Parameters<typeof findConnector>[0]["db"],
  connectorId: string,
  password: string,
): Promise<WebDAVClient> {
  const connector = await findConnector({ db, connectorId, type: "server" })

  return createClient(`http://localhost:${process.env.PORT}/webdav`, {
    username: connector.username,
    password,
  })
}

async function resolveClientAndPath(
  params: Pick<
    PluginMetadataParams<"server">,
    "link" | "providerCredentials" | "db"
  >,
): Promise<{ client: WebDAVClient; filePath: string }> {
  const { link, providerCredentials, db } = params
  const connectorId = link.data?.connectorId

  if (!connectorId || !providerCredentials || !db) {
    throw new Error("Server credentials (password) and connector are required")
  }

  const client = await createServerWebdavClient(
    db,
    connectorId,
    providerCredentials.password,
  )

  const filePath = link.data?.filePath

  if (!filePath) {
    throw new Error("Server link is missing filePath")
  }

  return { client, filePath }
}

/**
 * oboku runs the WebDAV server of the `server` source itself, at an address
 * that the user never enters, so a failure of that server is oboku's own.
 */
const SERVER_SOURCE_ERROR_CODES: ErrorCodesByKind = {
  "no-answer": undefined,
  "timed-out": undefined,
  refused: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  "not-found": ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  "rate-limited": undefined,
  "error-status": undefined,
  "unreadable-answer": undefined,
}

export const sourcePlugin: SourcePlugin<"server"> = {
  type: PLUGIN_SERVER_TYPE,
  errorCodes: SERVER_SOURCE_ERROR_CODES,
  toLinkIdentity: (item, ctx) =>
    toConnectorIdentity(ctx, {
      type: PLUGIN_SERVER_TYPE,
      data: itemIdentityFields.server(item.linkData),
    }),
  toShelfIdentity: (item, ctx) =>
    toConnectorIdentity(ctx, {
      type: PLUGIN_SERVER_TYPE,
      data: itemIdentityFields.server(item.linkData),
    }),
  getFolderMetadata: async (params) => {
    const { client, filePath } = await resolveClientAndPath(params)

    return getFolderMetadataFromWebdav(client, filePath)
  },
  getFileMetadata: async (params) => {
    const { client, filePath } = await resolveClientAndPath(params)

    return getFileMetadataFromWebdav(client, filePath)
  },
  download: async (link, providerCredentials, db) => {
    const { client, filePath } = await resolveClientAndPath({
      link,
      providerCredentials,
      db,
    })

    return downloadFromWebdav(client, filePath)
  },
  findMovedLinks: findNoMovedLinks,
  sync: async (options) => {
    const { providerCredentials, librarySync, db } = options
    const { connectorId } = getDataFromLibrarySync<"server">(librarySync) ?? {}

    if (!connectorId || !providerCredentials?.password) {
      throw new Error("library sync not found or invalid")
    }

    const client = await createServerWebdavClient(
      db,
      connectorId,
      providerCredentials.password,
    )

    const sourceItems = await walkDirectoryContents(
      client,
      "/",
      connectorId,
      withoutFileFacts,
    )

    /**
     * The WebDAV root "/" lists each server source as a top-level folder.
     * These sources are administrative mount points, not user-organized
     * folders, so we flatten them out. This way the folders *within*
     * each source become the first-level items and are treated as
     * shelves by the sync logic.
     */
    const items = sourceItems.flatMap((item) =>
      item.type === "folder" && item.items ? item.items : [item],
    )

    return { items }
  },
}
