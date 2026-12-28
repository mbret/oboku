import { useLingui } from "@lingui/react/macro"
import type {
  LibrarySyncDocType,
  LibrarySyncDocTypeFor,
  SourceApiCredentials,
  SourceType,
} from "@oboku/shared"
import { useCreateRequestPopupDialog } from "./useCreateRequestPopupDialog"
import { pluginsByType } from "./configure"

type SynchronizeBySource = {
  [K in SourceType]: (
    librarySync: LibrarySyncDocTypeFor<K>,
  ) => Promise<{ providerCredentials: SourceApiCredentials<K> }>
}

const synchronizeWithPluginOf = <K extends SourceType>(
  synchronizeBySource: SynchronizeBySource,
  type: K,
  librarySync: LibrarySyncDocTypeFor<K>,
) => synchronizeBySource[type](librarySync)

/**
 * Calls each plugin's `useSynchronize` by name. Plugin members named `use*` are
 * hooks on purpose (see `SourcePlugin`), and hooks cannot run in a loop, so a
 * new plugin adds its line here.
 */
export const usePluginSynchronize = () => {
  const { i18n } = useLingui()
  const createRequestPopupDialog = useCreateRequestPopupDialog()
  const optionsFor = (type: SourceType) => ({
    requestPopup: createRequestPopupDialog({
      name: i18n._(pluginsByType[type].name),
    }),
  })

  const synchronizeBySource: SynchronizeBySource = {
    DRIVE: pluginsByType.DRIVE.useSynchronize(optionsFor("DRIVE")).mutateAsync,
    URI: pluginsByType.URI.useSynchronize(optionsFor("URI")).mutateAsync,
    dropbox: pluginsByType.dropbox.useSynchronize(optionsFor("dropbox"))
      .mutateAsync,
    file: pluginsByType.file.useSynchronize(optionsFor("file")).mutateAsync,
    koofr: pluginsByType.koofr.useSynchronize(optionsFor("koofr")).mutateAsync,
    "one-drive": pluginsByType["one-drive"].useSynchronize(
      optionsFor("one-drive"),
    ).mutateAsync,
    opds: pluginsByType.opds.useSynchronize(optionsFor("opds")).mutateAsync,
    server: pluginsByType.server.useSynchronize(optionsFor("server"))
      .mutateAsync,
    "synology-drive": pluginsByType["synology-drive"].useSynchronize(
      optionsFor("synology-drive"),
    ).mutateAsync,
    "synology-file-station": pluginsByType[
      "synology-file-station"
    ].useSynchronize(optionsFor("synology-file-station")).mutateAsync,
    webdav: pluginsByType.webdav.useSynchronize(optionsFor("webdav"))
      .mutateAsync,
  }

  return function synchronize(librarySync: LibrarySyncDocType) {
    return synchronizeWithPluginOf(
      synchronizeBySource,
      librarySync.type,
      librarySync,
    )
  }
}
