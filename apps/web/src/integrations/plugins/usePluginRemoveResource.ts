import type { LinkDocType, SourceType } from "@oboku/shared"
import { pluginsByType } from "./configure"
import type { RemoveResourceResult } from "./types"
import { useMutation } from "@tanstack/react-query"

export type RemoveResourceGroup = {
  type: LinkDocType["type"]
  links: readonly LinkDocType[]
}

export type RemoveResourceGroupHandler = (
  group: RemoveResourceGroup,
) => Promise<RemoveResourceResult<LinkDocType["type"]>>

type LinkOfType<T extends SourceType> = Extract<LinkDocType, { type: T }>

type RemoveResourceBySource = {
  [K in SourceType]: (
    links: readonly LinkOfType<K>[],
  ) => Promise<RemoveResourceResult<K>>
}

const isLinkOfType =
  <T extends SourceType>(type: T) =>
  (link: LinkDocType): link is LinkOfType<T> =>
    link.type === type

const removeResourceWithPluginOf = <K extends SourceType>(
  removeResourceBySource: RemoveResourceBySource,
  type: K,
  links: readonly LinkDocType[],
) => removeResourceBySource[type](links.filter(isLinkOfType(type)))

/**
 * Calls each plugin's `useRemoveResource` by name. Plugin members named `use*` are
 * hooks on purpose (see `SourcePlugin`), and hooks cannot run in a loop, so a
 * new plugin adds its line here.
 */
export const usePluginRemoveResource = () => {
  const removeResourceBySource: RemoveResourceBySource = {
    DRIVE: pluginsByType.DRIVE.useRemoveResource(),
    URI: pluginsByType.URI.useRemoveResource(),
    dropbox: pluginsByType.dropbox.useRemoveResource(),
    file: pluginsByType.file.useRemoveResource(),
    koofr: pluginsByType.koofr.useRemoveResource(),
    "one-drive": pluginsByType["one-drive"].useRemoveResource(),
    opds: pluginsByType.opds.useRemoveResource(),
    server: pluginsByType.server.useRemoveResource(),
    "synology-drive": pluginsByType["synology-drive"].useRemoveResource(),
    "synology-file-station":
      pluginsByType["synology-file-station"].useRemoveResource(),
    webdav: pluginsByType.webdav.useRemoveResource(),
  }

  return useMutation({
    mutationFn: async function removeResourceGroup(group: RemoveResourceGroup) {
      return removeResourceWithPluginOf(
        removeResourceBySource,
        group.type,
        group.links,
      )
    },
  })
}
