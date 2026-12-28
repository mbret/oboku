import { useLingui } from "@lingui/react/macro"
import type { SourceApiCredentials, SourceType } from "@oboku/shared"
import type { UseMutationOptions } from "@tanstack/react-query"
import { useCreateRequestPopupDialog } from "./useCreateRequestPopupDialog"
import type {
  UseRefreshMetadataRequest,
  UseRefreshMetadataVariables,
} from "./types"
import { pluginsByType } from "./configure"

type RefreshMetadataBySource = {
  [K in SourceType]: (
    variables: UseRefreshMetadataVariables<K>,
  ) => Promise<{ providerCredentials: SourceApiCredentials<K> }>
}

const refreshMetadataWithPluginOf = <K extends SourceType>(
  refreshMetadataBySource: RefreshMetadataBySource,
  variables: UseRefreshMetadataVariables<K>,
) => refreshMetadataBySource[variables.linkType](variables)

/**
 * Calls each plugin's `useRefreshMetadata` by name. Plugin members named `use*` are
 * hooks on purpose (see `SourcePlugin`), and hooks cannot run in a loop, so a
 * new plugin adds its line here.
 */
export const usePluginRefreshMetadata = (
  options?: Pick<UseMutationOptions, "meta">,
) => {
  const { i18n } = useLingui()
  const createRequestPopupDialog = useCreateRequestPopupDialog()
  const optionsFor = (type: SourceType) => ({
    requestPopup: createRequestPopupDialog({
      name: i18n._(pluginsByType[type].name),
    }),
    meta: options?.meta,
  })

  const refreshMetadataBySource: RefreshMetadataBySource = {
    DRIVE: pluginsByType.DRIVE.useRefreshMetadata(optionsFor("DRIVE"))
      .mutateAsync,
    URI: pluginsByType.URI.useRefreshMetadata(optionsFor("URI")).mutateAsync,
    dropbox: pluginsByType.dropbox.useRefreshMetadata(optionsFor("dropbox"))
      .mutateAsync,
    file: pluginsByType.file.useRefreshMetadata(optionsFor("file")).mutateAsync,
    koofr: pluginsByType.koofr.useRefreshMetadata(optionsFor("koofr"))
      .mutateAsync,
    "one-drive": pluginsByType["one-drive"].useRefreshMetadata(
      optionsFor("one-drive"),
    ).mutateAsync,
    opds: pluginsByType.opds.useRefreshMetadata(optionsFor("opds")).mutateAsync,
    server: pluginsByType.server.useRefreshMetadata(optionsFor("server"))
      .mutateAsync,
    "synology-drive": pluginsByType["synology-drive"].useRefreshMetadata(
      optionsFor("synology-drive"),
    ).mutateAsync,
    "synology-file-station": pluginsByType[
      "synology-file-station"
    ].useRefreshMetadata(optionsFor("synology-file-station")).mutateAsync,
    webdav: pluginsByType.webdav.useRefreshMetadata(optionsFor("webdav"))
      .mutateAsync,
  }

  return function refreshMetadata(variables: UseRefreshMetadataRequest) {
    return refreshMetadataWithPluginOf(refreshMetadataBySource, variables)
  }
}
