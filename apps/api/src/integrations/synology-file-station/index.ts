import { Logger } from "@nestjs/common"
import {
  getDataFromLibrarySync,
  itemIdentityFields,
  PLUGIN_SYNOLOGY_FILE_STATION_TYPE,
  type SourceApiCredentials,
} from "@oboku/shared"
import type createNano from "nano"
import { findConnector } from "../plugins/connectorHelpers.js"
import { toConnectorIdentity } from "../plugins/helpers.js"
import { CONNECTOR_ERROR_CODES } from "../plugins/sourceErrorCodes.js"
import {
  MODIFIED_AT_UNSUPPORTED,
  type PluginMetadataParams,
  type SourcePlugin,
  type SyncContext,
} from "../plugins/types.js"
import {
  downloadSynologyFileStationStream,
  getSynologyFileStationItemMetadata,
  getSynologyFileStationSession,
} from "./client.js"
import { findMovedSynologyFileStationLinks } from "./findMovedSynologyFileStationLinks.js"
import { listSynchronizeAbleItems } from "./listSynchronizeAbleItems.js"
import { SynologyFileStationIntegrationModule } from "./synology-file-station-integration.module.js"

const logger = new Logger("SynologyFileStationPlugin")

const openSession = async ({
  connectorId,
  db,
  providerCredentials,
}: {
  connectorId: string
  db: createNano.DocumentScope<unknown>
  providerCredentials: SourceApiCredentials<"synology-file-station">
}) =>
  getSynologyFileStationSession({
    connector: await findConnector({
      db,
      connectorId,
      type: PLUGIN_SYNOLOGY_FILE_STATION_TYPE,
    }),
    providerCredentials,
  })

const openSessionForLink = async ({
  link,
  providerCredentials,
  db,
}: Pick<
  PluginMetadataParams<"synology-file-station">,
  "link" | "providerCredentials" | "db"
>) => {
  const connectorId = link.data.connectorId

  if (!connectorId || !providerCredentials || !db) {
    throw new Error(
      "Synology File Station credentials (password) and connector are required",
    )
  }

  const session = await openSession({ connectorId, db, providerCredentials })

  return { session, path: link.data.filePath }
}

const readLibrarySync = ({
  librarySync,
  db,
  providerCredentials,
}: SyncContext<"synology-file-station">) => {
  const { connectorId, items = [] } =
    getDataFromLibrarySync<"synology-file-station">(librarySync) ?? {}

  if (!connectorId || items.length === 0 || !providerCredentials) {
    throw new Error("library sync not found or invalid")
  }

  return {
    connectorId,
    pickedPaths: items,
    openLibrarySyncSession: function openLibrarySyncSession() {
      return openSession({ connectorId, db, providerCredentials })
    },
  }
}

export const sourcePlugin: SourcePlugin<"synology-file-station"> = {
  type: PLUGIN_SYNOLOGY_FILE_STATION_TYPE,
  errorCodes: CONNECTOR_ERROR_CODES,
  integrationModule: SynologyFileStationIntegrationModule,
  toLinkIdentity: (item, ctx) =>
    toConnectorIdentity(ctx, {
      type: PLUGIN_SYNOLOGY_FILE_STATION_TYPE,
      data: itemIdentityFields["synology-file-station"](item.linkData),
    }),
  toShelfIdentity: (item, ctx) =>
    toConnectorIdentity(ctx, {
      type: PLUGIN_SYNOLOGY_FILE_STATION_TYPE,
      data: itemIdentityFields["synology-file-station"](item.linkData),
    }),
  getFileMetadata: async (params) => {
    const metadata = await getSynologyFileStationItemMetadata(
      await openSessionForLink(params),
    )

    return {
      bookMetadata: {
        size: metadata.size?.toString(),
      },
      canDownload: metadata.canDownload,
      modifiedAt: metadata.modifiedAt ?? MODIFIED_AT_UNSUPPORTED,
      name: metadata.name,
    }
  },
  getFolderMetadata: async (params) => {
    const metadata = await getSynologyFileStationItemMetadata(
      await openSessionForLink(params),
    )

    return {
      modifiedAt: metadata.modifiedAt,
      name: metadata.name,
    }
  },
  download: async (link, providerCredentials, db) =>
    downloadSynologyFileStationStream(
      await openSessionForLink({ link, providerCredentials, db }),
    ),
  findMovedLinks: async (listing, ctx) => {
    const { connectorId, pickedPaths, openLibrarySyncSession } =
      readLibrarySync(ctx)

    return findMovedSynologyFileStationLinks({
      ...listing,
      connectorId,
      pickedPaths,
      openSession: openLibrarySyncSession,
      db: ctx.db,
    })
  },
  sync: async (ctx) => {
    const { connectorId, pickedPaths, openLibrarySyncSession } =
      readLibrarySync(ctx)
    const session = await openLibrarySyncSession()

    logger.log(
      `Starting Synology File Station sync for library sync ${ctx.dataSourceId} with ${pickedPaths.length} selected item(s)`,
    )

    return {
      items: await listSynchronizeAbleItems({
        connectorId,
        paths: pickedPaths,
        session,
      }),
    }
  },
}
