/**
 * @see https://github.com/dropbox/dropbox-sdk-js/tree/main/examples/javascript/download
 */
import type {
  ConnectableConnectorPlugin,
  SourcePlugin,
  SyncContext,
} from "../plugins/types.js"
import { CONNECTOR_ERROR_CODES } from "../plugins/sourceErrorCodes.js"
import {
  getDataFromLibrarySync,
  type WebDAVLibrarySyncDocType,
  type WebdavConnectorDocType,
  itemIdentityFields,
} from "@oboku/shared"
import { isRecord } from "../../http/isRecord.js"
import { createWebdavClient } from "./client.js"
import {
  findConnector,
  type getConnectorById,
  requireConnectorPassword,
} from "../plugins/connectorHelpers.js"
import {
  getFileMetadataFromWebdav,
  getFolderMetadataFromWebdav,
  downloadFromWebdav,
  throwWebdavFailure,
  toStatedFileFacts,
  walkDirectoryContents,
} from "./operations.js"
import { toConnectorIdentity } from "../plugins/helpers.js"
import { findMovedWebdavLinks } from "./findMovedWebdavLinks.js"
import { streamWebdavFile } from "./streamWebdavFile.js"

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
}) =>
  createWebdavClient(connection)
    .getDirectoryContents(path, { signal })
    .catch(throwWebdavFailure)

/** Lists the connector's root, as the app's connection test does. */
const signInToWebdav = async ({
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

  return { client, connectorId, rootDirectory: `/${directory ?? ""}` }
}

export const sourcePlugin: SourcePlugin<"webdav"> &
  ConnectableConnectorPlugin<"webdav"> = {
  type: WEBDAV_TYPE,
  errorCodes: CONNECTOR_ERROR_CODES,
  toLinkIdentity: (item, ctx) =>
    toConnectorIdentity(ctx, {
      type: WEBDAV_TYPE,
      data: itemIdentityFields.webdav(item.linkData),
    }),
  toShelfIdentity: (item, ctx) =>
    toConnectorIdentity(ctx, {
      type: WEBDAV_TYPE,
      data: itemIdentityFields.webdav(item.linkData),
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
    const { client, connectorId, rootDirectory } =
      await resolveLibrarySyncClient(ctx)

    return findMovedWebdavLinks({
      ...listing,
      connectorId,
      rootDirectory,
      client,
      db: ctx.db,
    })
  },
  sync: async (options) => {
    const { client, connectorId, rootDirectory } =
      await resolveLibrarySyncClient(options)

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
  streamProxiedFile: async ({ link, providerCredentials, db }) => {
    const password = requireConnectorPassword(providerCredentials)
    const connector = await findConnector({
      db,
      connectorId: link.data.connectorId,
      type: WEBDAV_TYPE,
    })

    return streamWebdavFile({
      connector,
      password,
      filePath: link.data.filePath,
    })
  },
  signInToConnector: signInToWebdav,
  streamConnectorFile: ({ connector, password, link }) =>
    streamWebdavFile({ connector, password, filePath: link.data.filePath }),
}
