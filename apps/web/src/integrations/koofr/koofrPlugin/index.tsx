import { SvgIcon } from "@mui/material"
import { PLUGIN_KOOFR_TYPE } from "@oboku/shared"
import KoofrIconAsset from "../../../assets/koofr.svg?react"
import { connectorSourceHooks } from "../../plugins/common/connectorSourceHooks"
import { useFilePathLinkInfo } from "../../plugins/common/linkInfo"
import type { SourcePlugin } from "../../plugins/types"
import { ConnectorIntegrationScreen } from "../../../connectors/ConnectorIntegrationScreen"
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
  canSynchronize: true,
  Icon: KoofrIcon,
  integration: {
    description: "Manage contents from Koofr",
    Screen: function KoofrIntegrationScreen() {
      return <ConnectorIntegrationScreen title="Koofr" connectorType="koofr" />
    },
  },
  UploadBookComponent: UploadBook,
  DownloadBookComponent: DownloadBook,
  ConnectorForm,
  LibrarySyncForm,
  useLinkInfo: useFilePathLinkInfo,
  useLibrarySyncInfo,
  ...connectorSourceHooks(PLUGIN_KOOFR_TYPE),
  useSignOut: function useKoofrSignOut() {
    return function signOutWithoutSession() {}
  },
}
