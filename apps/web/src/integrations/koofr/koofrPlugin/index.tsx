import { SvgIcon } from "@mui/material"
import { PLUGIN_KOOFR_TYPE } from "@oboku/shared"
import KoofrIconAsset from "../../../assets/koofr.svg?react"
import { createConnectorRefreshMetadata } from "../../plugins/common/createConnectorRefreshMetadata"
import { createConnectorSynchronize } from "../../plugins/common/createConnectorSynchronize"
import { useFilePathLinkInfo } from "../../plugins/common/linkInfo"
import { useUnsupportedRemoveResource } from "../../plugins/common/useUnsupportedRemoveResource"
import type { SourcePlugin } from "../../plugins/types"
import { DownloadBook } from "./DownloadBook"
import { LibrarySyncForm } from "./LibrarySyncForm"
import { UploadBook } from "./UploadBook"
import { ConnectorForm } from "./connectors/ConnectorForm"
import { useLibrarySyncInfo } from "./useLibrarySyncInfo"

const KoofrIcon = (props: React.ComponentProps<typeof SvgIcon>) => (
  <SvgIcon {...props}>
    <KoofrIconAsset />
  </SvgIcon>
)

export const plugin: SourcePlugin<"koofr"> = {
  type: PLUGIN_KOOFR_TYPE,
  name: "Koofr",
  canRemoveResource: false,
  canSynchronize: true,
  Icon: KoofrIcon,
  UploadBookComponent: UploadBook,
  DownloadBookComponent: DownloadBook,
  ConnectorForm,
  LibrarySyncForm,
  useLinkInfo: useFilePathLinkInfo,
  useLibrarySyncInfo,
  useRefreshMetadata: createConnectorRefreshMetadata(PLUGIN_KOOFR_TYPE),
  useSynchronize: createConnectorSynchronize(PLUGIN_KOOFR_TYPE),
  useRemoveResource: useUnsupportedRemoveResource,
  useSignOut: function useKoofrSignOut() {
    return function signOutWithoutSession() {}
  },
}
