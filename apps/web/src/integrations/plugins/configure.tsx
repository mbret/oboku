import type { SourceType } from "@oboku/shared"
import type { SourcePlugin } from "./types"
import { toSourceUrlSegment } from "./sourceUrlSegment"
import { plugin as dropbox } from "../dropbox/dropboxPlugin"
import { plugin as google } from "../google/googleDrivePlugin"
import { plugin as file } from "./local"
import { plugin as koofr } from "../koofr/koofrPlugin"
import { plugin as oneDrive } from "../one-drive/oneDrivePlugin"
import { plugin as opds } from "../opds/opdsPlugin"
import { plugin as server } from "../server/serverPlugin"
import { plugin as synologyDrive } from "../synology/drive/synologyDrivePlugin"
import { plugin as synologyFileStation } from "../synology/file-station/synologyFileStationPlugin"
import uri from "./uri"
import webdav from "../webdav/webdavPlugin"

type PluginsByType = {
  [K in SourceType]: SourcePlugin<K>
}

export const pluginsByType: PluginsByType = {
  DRIVE: google,
  URI: uri,
  dropbox,
  file,
  koofr,
  "one-drive": oneDrive,
  opds,
  server,
  "synology-drive": synologyDrive,
  "synology-file-station": synologyFileStation,
  webdav,
}

export type Plugin = (typeof pluginsByType)[keyof typeof pluginsByType]

export const plugins = Object.values(pluginsByType)

export function getPluginByType<T extends SourceType>(type: T) {
  return pluginsByType[type]
}

export function isPluginType(type: string | undefined): type is SourceType {
  return type !== undefined && Object.hasOwn(pluginsByType, type)
}

export function findPluginByUrlSegment(segment: string | undefined) {
  return plugins.find((plugin) => toSourceUrlSegment(plugin.type) === segment)
}
