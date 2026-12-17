import type { SourceType } from "@oboku/shared"
import { Logger } from "../../debug/logger.shared"
import { pluginsByType } from "./configure"

/**
 * Calls each plugin's `useSignOut` by name. Plugin members named `use*` are
 * hooks on purpose (see `SourcePlugin`), and hooks cannot run in a loop, so a
 * new plugin adds its line here.
 */
export const usePluginsSignOut = () => {
  const signOutBySource: Record<SourceType, () => void> = {
    DRIVE: pluginsByType.DRIVE.useSignOut(),
    URI: pluginsByType.URI.useSignOut(),
    dropbox: pluginsByType.dropbox.useSignOut(),
    file: pluginsByType.file.useSignOut(),
    koofr: pluginsByType.koofr.useSignOut(),
    "one-drive": pluginsByType["one-drive"].useSignOut(),
    opds: pluginsByType.opds.useSignOut(),
    server: pluginsByType.server.useSignOut(),
    "synology-drive": pluginsByType["synology-drive"].useSignOut(),
    "synology-file-station":
      pluginsByType["synology-file-station"].useSignOut(),
    webdav: pluginsByType.webdav.useSignOut(),
  }

  return function signOutPlugins() {
    Object.entries(signOutBySource).forEach(function signOutPlugin([
      type,
      signOut,
    ]) {
      try {
        signOut()
      } catch (error) {
        Logger.error(`Failed to sign out of the ${type} plugin`, error)
      }
    })
  }
}
