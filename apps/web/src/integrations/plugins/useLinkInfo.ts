import type { SourceType } from "@oboku/shared"
import { useBook } from "../../books/states"
import { useLink } from "../../links/states"
import { pluginsByType } from "./configure"
import type { UseLinkInfo } from "./types"

/**
 * Calls each plugin's `useLinkInfo` by name. Plugin members named `use*` are
 * hooks on purpose (see `SourcePlugin`), and hooks cannot run in a loop, so a
 * new plugin adds its line here.
 */
export const useLinkInfo = (bookId?: string) => {
  const { data: book } = useBook({ id: bookId })
  const { data: link } = useLink({ id: book?.links[0] })
  const paramsFor = (type: SourceType) => ({
    enabled: link?.type === type,
    linkData: link?.data,
  })

  const linkInfoBySource: Record<SourceType, ReturnType<UseLinkInfo>> = {
    DRIVE: pluginsByType.DRIVE.useLinkInfo(paramsFor("DRIVE")),
    URI: pluginsByType.URI.useLinkInfo(paramsFor("URI")),
    dropbox: pluginsByType.dropbox.useLinkInfo(paramsFor("dropbox")),
    file: pluginsByType.file.useLinkInfo(paramsFor("file")),
    koofr: pluginsByType.koofr.useLinkInfo(paramsFor("koofr")),
    "one-drive": pluginsByType["one-drive"].useLinkInfo(paramsFor("one-drive")),
    opds: pluginsByType.opds.useLinkInfo(paramsFor("opds")),
    server: pluginsByType.server.useLinkInfo(paramsFor("server")),
    "synology-drive": pluginsByType["synology-drive"].useLinkInfo(
      paramsFor("synology-drive"),
    ),
    "synology-file-station": pluginsByType["synology-file-station"].useLinkInfo(
      paramsFor("synology-file-station"),
    ),
    webdav: pluginsByType.webdav.useLinkInfo(paramsFor("webdav")),
  }

  return link ? linkInfoBySource[link.type] : { data: { label: undefined } }
}
