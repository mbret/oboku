import { Logger } from "@nestjs/common"
import {
  getDataFromLibrarySync,
  itemIdentityFields,
  PLUGIN_SYNOLOGY_FILE_STATION_TYPE,
} from "@oboku/shared"
import { toConnectorIdentity } from "../plugins/helpers.js"
import { CONNECTOR_ERROR_CODES } from "../plugins/sourceErrorCodes.js"
import {
  MODIFIED_AT_UNSUPPORTED,
  type PluginMetadataParams,
  type SourcePlugin,
  type SyncContext,
} from "../plugins/types.js"
import {
  openSynologyConnectorSession,
  type SynologyConnectorSignIn,
} from "../synology/openSynologyConnectorSession.js"
import {
  downloadSynologyFileStationStream,
  getSynologyFileStationItemMetadata,
  signInSynologyFileStation,
} from "./client.js"
import { findMovedSynologyFileStationLinks } from "./findMovedSynologyFileStationLinks.js"
import { listSynchronizeAbleItems } from "./listSynchronizeAbleItems.js"
import { SynologyFileStationIntegrationModule } from "./synology-file-station-integration.module.js"

const logger = new Logger("SynologyFileStationPlugin")

const synologyFileStationSignIn: SynologyConnectorSignIn = {
  connectorType: PLUGIN_SYNOLOGY_FILE_STATION_TYPE,
  signIn: signInSynologyFileStation,
}

const openSessionForLink = async ({
  link,
  providerCredentials,
  db,
}: Pick<
  PluginMetadataParams<"synology-file-station">,
  "link" | "providerCredentials" | "db"
>) => ({
  path: link.data.filePath,
  session: await openSynologyConnectorSession({
    ...synologyFileStationSignIn,
    connectorId: link.data.connectorId,
    db,
    providerCredentials,
  }),
})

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
      return openSynologyConnectorSession({
        ...synologyFileStationSignIn,
        connectorId,
        db,
        providerCredentials,
      })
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
