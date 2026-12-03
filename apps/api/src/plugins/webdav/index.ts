/**
 * @see https://github.com/dropbox/dropbox-sdk-js/tree/main/examples/javascript/download
 */
import type { SourcePlugin, SyncContext } from "../types.js"
import {
  getDataFromLibrarySync,
  type WebDAVLibrarySyncDocType,
  type WebdavConnectorDocType,
} from "@oboku/shared"
import { AuthType, createClient } from "webdav"
import { isRecord } from "../../http/isRecord.js"
import { getUserAddressRequestOptions } from "../../http/userAddressAgents.js"
import { findConnector, type getConnectorById } from "../connectorHelpers.js"
import {
  getFileMetadataFromWebdav,
  getFolderMetadataFromWebdav,
  downloadFromWebdav,
  toStatedFileFacts,
  walkDirectoryContents,
} from "./operations.js"
import { findConnectorCandidates } from "../helpers.js"
import { findMovedWebdavLinks } from "./findMovedWebdavLinks.js"

const WEBDAV_TYPE = "webdav" satisfies WebDAVLibrarySyncDocType["type"]

async function resolveClientAndPath(params: {
  link: { data: { connectorId?: string; filePath?: string } }
  providerCredentials?: { password: string } | null
  db?: Parameters<typeof getConnectorById>[0]
}) {
  const { link, providerCredentials, db } = params
  const connectorId = link.data.connectorId
  const filePath = link.data.filePath

  if (!connectorId || !filePath || !providerCredentials || !db) {
    throw new Error(
      "WebDAV credentials (password), connector, and filePath are required",
    )
  }

  const client = await createConnectorClient({
    db,
    connectorId,
    password: providerCredentials.password,
  })

  return { client, filePath }
}

const createConnectorClient = async ({
  db,
  connectorId,
  password,
}: {
  db: Parameters<typeof getConnectorById>[0]
  connectorId: string
  password: string
}) => {
  const connector = await findConnector({ db, connectorId, type: WEBDAV_TYPE })

  return createWebdavClient({ ...connector, password })
}

export const createWebdavClient = (connector: {
  allowSelfSigned?: boolean
  password: string
  url: string
  username: string
}) =>
  createClient(connector.url, {
    username: connector.username,
    password: connector.password,
    authType: AuthType.Auto,
    ...getUserAddressRequestOptions({
      allowSelfSigned: connector.allowSelfSigned,
    }),
  })

export const isWebdavConnector = (
  value: unknown,
): value is WebdavConnectorDocType =>
  isRecord(value) &&
  value.type === WEBDAV_TYPE &&
  typeof value.id === "string" &&
  typeof value.url === "string" &&
  typeof value.username === "string" &&
  typeof value.passwordAsSecretId === "string" &&
  (value.allowSelfSigned === undefined ||
    typeof value.allowSelfSigned === "boolean") &&
  (value.proxyThroughServer === undefined ||
    typeof value.proxyThroughServer === "boolean")

export const listWebdavDirectory = ({
  path,
  signal,
  ...connection
}: Parameters<typeof createWebdavClient>[0] & {
  path: string
  signal: AbortSignal
}) => createWebdavClient(connection).getDirectoryContents(path, { signal })

/** Lists the connector's root, as the app's connection test does. */
export const signInToWebdav = async ({
  connector,
  password,
  signal,
}: {
  connector: WebdavConnectorDocType
  password: string
  signal: AbortSignal
}) => {
  await listWebdavDirectory({ ...connector, password, path: "/", signal })
}

const resolveLibrarySyncClient = async ({
  providerCredentials,
  librarySync,
  db,
}: SyncContext<"webdav">) => {
  const { connectorId, directory } =
    getDataFromLibrarySync<"webdav">(librarySync) ?? {}

  if (!connectorId || !providerCredentials?.password) {
    throw new Error("library sync not found or invalid")
  }

  const client = await createConnectorClient({
    db,
    connectorId,
    password: providerCredentials.password,
  })

  return { client, connectorId, directory }
}

export const sourcePlugin: SourcePlugin<"webdav"> = {
  type: WEBDAV_TYPE,
  getLinkCandidatesForItem: async (item, ctx) => ({
    links: await findConnectorCandidates(ctx, "link", {
      type: WEBDAV_TYPE,
      data: {
        connectorId: item.linkData.connectorId,
        filePath: item.linkData.filePath,
      },
    }),
  }),
  getCollectionCandidatesForItem: async (item, ctx) => ({
    collections: await findConnectorCandidates(ctx, "obokucollection", {
      type: WEBDAV_TYPE,
      data: {
        connectorId: item.linkData.connectorId,
        filePath: item.linkData.filePath,
      },
    }),
  }),
  getFileMetadata: async ({ link, providerCredentials, db }) => {
    const { client, filePath } = await resolveClientAndPath({
      link,
      providerCredentials,
      db,
    })

    return getFileMetadataFromWebdav(client, filePath)
  },
  getFolderMetadata: async ({ link, providerCredentials, db }) => {
    const { client, filePath } = await resolveClientAndPath({
      link,
      providerCredentials,
      db,
    })

    return getFolderMetadataFromWebdav(client, filePath)
  },
  download: async (link, providerCredentials, db) => {
    const { client, filePath } = await resolveClientAndPath({
      link,
      providerCredentials,
      db,
    })

    return downloadFromWebdav(client, filePath)
  },
  findMovedLinks: async (listing, ctx) => {
    const { client, connectorId, directory } =
      await resolveLibrarySyncClient(ctx)

    return findMovedWebdavLinks({
      ...listing,
      connectorId,
      directory,
      client,
      db: ctx.db,
    })
  },
  sync: async (options) => {
    const { client, connectorId, directory } =
      await resolveLibrarySyncClient(options)
    const rootDirectory = `/${directory ?? ""}`

    const items = await walkDirectoryContents(
      client,
      rootDirectory,
      connectorId,
      toStatedFileFacts,
    )

    return {
      name: rootDirectory,
      items,
    }
  },
}
