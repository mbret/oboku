import type {
  LibrarySyncDocType,
  LibrarySyncDocTypeFor,
  SourceType,
} from "@oboku/shared"
import type { DeepReadonly } from "rxdb"
import { pluginsByType } from "./configure"
import type { UseLibrarySyncInfo } from "./types"

const isLibrarySyncOfType = <T extends SourceType>(
  librarySync: DeepReadonly<LibrarySyncDocType>,
  type: T,
): librarySync is DeepReadonly<LibrarySyncDocTypeFor<T>> =>
  librarySync.type === type

/**
 * Calls each plugin's `useLibrarySyncInfo` by name. Plugin members named `use*` are
 * hooks on purpose (see `SourcePlugin`), and hooks cannot run in a loop, so a
 * new plugin adds its line here.
 */
export const usePluginLibrarySyncLabel = (
  librarySync?: DeepReadonly<LibrarySyncDocType> | null,
) => {
  const paramsFor = <T extends SourceType>(type: T) => {
    const librarySyncOfType =
      librarySync && isLibrarySyncOfType(librarySync, type)
        ? librarySync
        : undefined

    return { enabled: !!librarySyncOfType, librarySync: librarySyncOfType }
  }

  const librarySyncInfoBySource: Record<
    SourceType,
    ReturnType<UseLibrarySyncInfo>
  > = {
    DRIVE: pluginsByType.DRIVE.useLibrarySyncInfo(paramsFor("DRIVE")),
    URI: pluginsByType.URI.useLibrarySyncInfo(paramsFor("URI")),
    dropbox: pluginsByType.dropbox.useLibrarySyncInfo(paramsFor("dropbox")),
    file: pluginsByType.file.useLibrarySyncInfo(paramsFor("file")),
    koofr: pluginsByType.koofr.useLibrarySyncInfo(paramsFor("koofr")),
    "one-drive": pluginsByType["one-drive"].useLibrarySyncInfo(
      paramsFor("one-drive"),
    ),
    opds: pluginsByType.opds.useLibrarySyncInfo(paramsFor("opds")),
    server: pluginsByType.server.useLibrarySyncInfo(paramsFor("server")),
    "synology-drive": pluginsByType["synology-drive"].useLibrarySyncInfo(
      paramsFor("synology-drive"),
    ),
    "synology-file-station": pluginsByType[
      "synology-file-station"
    ].useLibrarySyncInfo(paramsFor("synology-file-station")),
    webdav: pluginsByType.webdav.useLibrarySyncInfo(paramsFor("webdav")),
  }

  return librarySync
    ? librarySyncInfoBySource[librarySync.type].name
    : undefined
}
