import type { ConnectableConnectorType, SourceType } from "@oboku/shared"
import { sourcePlugin as googleSourcePlugin } from "../google/index.js"
import { sourcePlugin as dropboxSourcePlugin } from "../dropbox/index.js"
import { sourcePlugin as oneDriveSourcePlugin } from "../one-drive/index.js"
import { sourcePlugin as koofrSourcePlugin } from "../koofr/index.js"
import { sourcePlugin as urlSourcePlugin } from "../uri/index.js"
import { sourcePlugin as webdavSourcePlugin } from "../webdav/index.js"
import { sourcePlugin as synologyDriveSourcePlugin } from "../synology-drive/index.js"
import { sourcePlugin as synologyFileStationSourcePlugin } from "../synology-file-station/index.js"
import { sourcePlugin as fileSourcePlugin } from "../file/index.js"
import { sourcePlugin as serverSourcePlugin } from "../server/index.js"
import { sourcePlugin as opdsSourcePlugin } from "../opds/index.js"
import type { ConnectableConnectorPlugin, SourcePlugin } from "./types.js"

type SourcePlugins = { [K in SourceType]: SourcePlugin<K> }

type ConnectablePlugins = {
  [K in ConnectableConnectorType]: ConnectableConnectorPlugin<K>
}

/**
 * Registry keyed by source type so that getPlugin(type) returns
 * SourcePlugin<typeof type> and plugin.sync is correctly typed.
 */
export const plugins: SourcePlugins & ConnectablePlugins = {
  DRIVE: googleSourcePlugin,
  dropbox: dropboxSourcePlugin,
  "one-drive": oneDriveSourcePlugin,
  koofr: koofrSourcePlugin,
  URI: urlSourcePlugin,
  webdav: webdavSourcePlugin,
  "synology-drive": synologyDriveSourcePlugin,
  "synology-file-station": synologyFileStationSourcePlugin,
  file: fileSourcePlugin,
  server: serverSourcePlugin,
  opds: opdsSourcePlugin,
}

const sourcePlugins: SourcePlugins = plugins

const connectablePlugins: ConnectablePlugins = plugins

/** Returns the plugin for the given source; sync return type is typed per source. */
export function getPlugin<T extends SourceType>(
  type: T,
): SourcePlugin<T> | undefined {
  return sourcePlugins[type]
}

export const getConnectablePlugin = <T extends ConnectableConnectorType>(
  type: T,
): ConnectableConnectorPlugin<T> => connectablePlugins[type]

export const INTEGRATION_MODULES = Object.values(sourcePlugins)
  .map(({ integrationModule }) => integrationModule)
  .filter((integrationModule) => integrationModule !== undefined)

export const PROXIED_FILE_SOURCE_TYPES = Object.values(sourcePlugins)
  .filter(function hasProxiedFile(plugin) {
    return plugin.streamProxiedFile !== undefined
  })
  .map(({ type }) => type)
