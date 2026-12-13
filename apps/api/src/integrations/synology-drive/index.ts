import {
  getDataFromLibrarySync,
  type LinkWithCredentials,
  PLUGIN_SYNOLOGY_DRIVE_TYPE,
  type SourceApiCredentials,
  itemIdentityFields,
} from "@oboku/shared"
import { Logger } from "@nestjs/common"
import type createNano from "nano"
import { type SourcePlugin, MODIFIED_AT_UNSUPPORTED } from "../plugins/types.js"
import { CONNECTOR_ERROR_CODES } from "../plugins/sourceErrorCodes.js"
import { findNoMovedLinks, toConnectorIdentity } from "../plugins/helpers.js"
import { findConnector } from "../plugins/connectorHelpers.js"
import {
  downloadSynologyDriveStream,
  getSynchronizeAbleLibrarySyncFromItems,
  getSynologyDriveItemMetadata,
  getSynologyDriveSession,
} from "./client.js"
import { SynologyDriveIntegrationModule } from "./synology-drive-integration.module.js"

const logger = new Logger("SynologyDrivePlugin")

const openSynologyDriveSessionForLink = async ({
  link,
  providerCredentials,
  db,
}: {
  link: LinkWithCredentials<"synology-drive">
  providerCredentials: SourceApiCredentials<"synology-drive">
  db?: createNano.DocumentScope<unknown>
}) => {
  const connectorId = link.data?.connectorId
  if (!connectorId || !providerCredentials || !db) {
    throw new Error(
      "Synology Drive credentials (password) and connector are required",
    )
  }
  const connector = await findConnector({
    db,
    connectorId,
    type: "synology-drive",
  })
  const session = await getSynologyDriveSession({
    connector: {
      allowSelfSigned: connector.allowSelfSigned,
      url: connector.url,
      username: connector.username,
    },
    providerCredentials,
  })

  return { session, fileId: link.data.fileId }
}

export const sourcePlugin: SourcePlugin<"synology-drive"> = {
  type: PLUGIN_SYNOLOGY_DRIVE_TYPE,
  errorCodes: CONNECTOR_ERROR_CODES,
  integrationModule: SynologyDriveIntegrationModule,
  toLinkIdentity: (item, ctx) =>
    toConnectorIdentity(ctx, {
      type: PLUGIN_SYNOLOGY_DRIVE_TYPE,
      data: itemIdentityFields["synology-drive"](item.linkData),
    }),
  toShelfIdentity: (item, ctx) =>
    toConnectorIdentity(ctx, {
      type: PLUGIN_SYNOLOGY_DRIVE_TYPE,
      data: itemIdentityFields["synology-drive"](item.linkData),
    }),
  getFileMetadata: async ({ link, providerCredentials, db }) => {
    const { session, fileId } = await openSynologyDriveSessionForLink({
      link,
      providerCredentials,
      db,
    })
    const metadata = await getSynologyDriveItemMetadata({
      fileId,
      session,
    })

    return {
      bookMetadata: {
        size: metadata.size?.toString(),
      },
      canDownload: metadata.type === "file",
      contentType: metadata.contentType,
      modifiedAt: metadata.modifiedAt ?? MODIFIED_AT_UNSUPPORTED,
      name: metadata.name,
    }
  },
  getFolderMetadata: async ({ link, providerCredentials, db }) => {
    const { session, fileId } = await openSynologyDriveSessionForLink({
      link,
      providerCredentials,
      db,
    })
    const metadata = await getSynologyDriveItemMetadata({
      fileId,
      session,
    })

    return {
      modifiedAt: metadata.modifiedAt,
      name: metadata.name,
    }
  },
  download: async (link, providerCredentials, db) => {
    const { session, fileId } = await openSynologyDriveSessionForLink({
      link,
      providerCredentials,
      db,
    })

    return downloadSynologyDriveStream({
      fileId,
      session,
    })
  },
  findMovedLinks: findNoMovedLinks,
  sync: async ({ librarySync, dataSourceId, db, providerCredentials }) => {
    const { connectorId, items = [] } =
      getDataFromLibrarySync<"synology-drive">(librarySync) ?? {}

    if (!connectorId || items.length === 0 || !providerCredentials) {
      throw new Error("library sync not found or invalid")
    }

    logger.log(
      `Starting Synology Drive sync for library sync ${dataSourceId} with ${items.length} selected item(s)`,
    )

    const connector = await findConnector({
      db,
      connectorId,
      type: "synology-drive",
    })

    const session = await getSynologyDriveSession({
      connector: {
        allowSelfSigned: connector.allowSelfSigned,
        url: connector.url,
        username: connector.username,
      },
      providerCredentials,
    })

    logger.log("Synology Drive session created")

    return getSynchronizeAbleLibrarySyncFromItems({
      connectorId,
      items,
      session,
    })
  },
}
