import { RssFeedRounded } from "@mui/icons-material"
import { PLUGIN_OPDS_TYPE } from "@oboku/shared"
import type { SourcePlugin } from "../../plugins/types"
import { useUnsupportedRemoveResource } from "../../plugins/common/useUnsupportedRemoveResource"
import { LibrarySyncForm } from "./LibrarySyncForm"
import { ConnectorForm } from "./connectors/ConnectorForm"
import { DownloadBook } from "./DownloadBook"
import { useLinkInfo } from "./useLinkInfo"
import { useRefreshMetadata } from "./useRefreshMetadata"
import { useLibrarySyncInfo } from "./useLibrarySyncInfo"
import { useSynchronize } from "./useSynchronize"

export const plugin: SourcePlugin<"opds"> = {
  type: PLUGIN_OPDS_TYPE,
  name: "OPDS catalog",
  canRemoveResource: false,
  canSynchronize: true,
  Icon: RssFeedRounded,
  LibrarySyncForm,
  ConnectorForm,
  DownloadBookComponent: DownloadBook,
  useLinkInfo,
  useLibrarySyncInfo,
  useRefreshMetadata,
  useSynchronize,
  useRemoveResource: useUnsupportedRemoveResource,
  useSignOut: function useOpdsSignOut() {
    return function signOutOfOpds() {}
  },
}
