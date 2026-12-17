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
  isEverythingOrPicked,
  WEBDAV_ROOT_PATH,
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
} from "./operations.js"
import { toConnectorIdentity } from "../plugins/helpers.js"
import { findMovedWebdavLinks } from "./findMovedWebdavLinks.js"
import { listSynchronizeAbleItems } from "./listSynchronizeAbleItems.js"
import { listWebdavDirectory } from "./listWebdavDirectory.js"
import { streamWebdavFile } from "./streamWebdavFile.js"
import { WebdavIntegrationModule } from "./webdav-integration.module.js"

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
  await listWebdavDirectory({
    ...connector,
    password,
    path: WEBDAV_ROOT_PATH,
    signal,
  })
}

const readLibrarySync = async ({
  providerCredentials,
  librarySync,
  db,
}: SyncContext<"webdav">) => {
  const {
    connectorId,
    everything = false,
    items = [],
  } = getDataFromLibrarySync<"webdav">(librarySync) ?? {}

  if (
    !connectorId ||
    !isEverythingOrPicked({ everything, items }) ||
    !providerCredentials?.password
  ) {
    throw new Error("library sync not found or invalid")
  }

  const client = await createConnectorClient({
    db,
    connectorId,
    password: providerCredentials.password,
  })

  return {
    client,
    connectorId,
    everything,
    pickedPaths: items,
    coveredPaths: everything ? [WEBDAV_ROOT_PATH] : items,
  }
}

export const sourcePlugin: SourcePlugin<"webdav"> &
  ConnectableConnectorPlugin<"webdav"> = {
  type: WEBDAV_TYPE,
  errorCodes: CONNECTOR_ERROR_CODES,
  integrationModule: WebdavIntegrationModule,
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
    const { client, connectorId, coveredPaths } = await readLibrarySync(ctx)

    return findMovedWebdavLinks({
      ...listing,
      connectorId,
      coveredPaths,
      client,
      db: ctx.db,
    })
  },
  sync: async (ctx) => {
    const { client, connectorId, everything, pickedPaths } =
      await readLibrarySync(ctx)

    return {
      items: await listSynchronizeAbleItems({
        client,
        connectorId,
        everything,
        paths: pickedPaths,
      }),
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
