import { Logger } from "@nestjs/common"
import {
  getDataFromLibrarySync,
  isEverythingOrPicked,
  itemIdentityFields,
  PLUGIN_SYNOLOGY_DRIVE_TYPE,
} from "@oboku/shared"
import { findNoMovedLinks, toConnectorIdentity } from "../../plugins/helpers.js"
import { CONNECTOR_ERROR_CODES } from "../../plugins/sourceErrorCodes.js"
import {
  MODIFIED_AT_UNSUPPORTED,
  type PluginMetadataParams,
  type SourcePlugin,
} from "../../plugins/types.js"
import {
  openSynologyConnectorSession,
  type SynologyConnectorSignIn,
} from "../common/openSynologyConnectorSession.js"
import {
  downloadSynologyDriveStream,
  getSynchronizeAbleLibrarySync,
  getSynologyDriveItemMetadata,
  signInSynologyDrive,
} from "./client.js"
import { SynologyDriveIntegrationModule } from "./synology-drive-integration.module.js"

const logger = new Logger("SynologyDrivePlugin")

const synologyDriveSignIn: SynologyConnectorSignIn = {
  connectorType: PLUGIN_SYNOLOGY_DRIVE_TYPE,
  signIn: signInSynologyDrive,
}

const openSessionForLink = async ({
  link,
  providerCredentials,
  db,
}: Pick<
  PluginMetadataParams<"synology-drive">,
  "link" | "providerCredentials" | "db"
>) => ({
  fileId: link.data.fileId,
  session: await openSynologyConnectorSession({
    ...synologyDriveSignIn,
    connectorId: link.data.connectorId,
    db,
    providerCredentials,
  }),
})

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
  getFileMetadata: async (params) => {
    const metadata = await getSynologyDriveItemMetadata(
      await openSessionForLink(params),
    )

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
  getFolderMetadata: async (params) => {
    const metadata = await getSynologyDriveItemMetadata(
      await openSessionForLink(params),
    )

    return {
      modifiedAt: metadata.modifiedAt,
      name: metadata.name,
    }
  },
  download: async (link, providerCredentials, db) =>
    downloadSynologyDriveStream(
      await openSessionForLink({ link, providerCredentials, db }),
    ),
  findMovedLinks: findNoMovedLinks,
  sync: async ({ librarySync, dataSourceId, db, providerCredentials }) => {
    const {
      connectorId,
      everything = false,
      items = [],
    } = getDataFromLibrarySync<"synology-drive">(librarySync) ?? {}

    if (
      !connectorId ||
      !isEverythingOrPicked({ everything, items }) ||
      !providerCredentials
    ) {
      throw new Error("library sync not found or invalid")
    }

    const scope = everything ? "everything" : `${items.length} picked item(s)`

    logger.log(
      `Starting Synology Drive sync for library sync ${dataSourceId} with ${scope}`,
    )

    return getSynchronizeAbleLibrarySync({
      connectorId,
      everything,
      items,
      session: await openSynologyConnectorSession({
        ...synologyDriveSignIn,
        connectorId,
        db,
        providerCredentials,
      }),
    })
  },
}
