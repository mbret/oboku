import type { SourcePlugin } from "../../plugins/types"
import { ConnectorIntegrationScreen } from "../../../connectors/ConnectorIntegrationScreen"
import { TYPE } from "./constants"
import { LibrarySyncForm } from "./LibrarySyncForm"
import { useLibrarySyncInfo } from "./useLibrarySyncInfo"
import { DownloadBook } from "./DownloadBook"
import { UploadBook } from "./UploadBook"
import { ConnectorForm } from "./connectors/ConnectorForm"
import { useFilePathLinkInfo as useLinkInfo } from "../../plugins/common/linkInfo"
import { connectorSourceHooks } from "../../plugins/common/connectorSourceHooks"
import { useNoSignOut } from "../../plugins/common/useNoSignOut"
import { SvgIcon } from "@mui/material"
import WebDAVIconAsset from "../../../assets/webdav-icon.svg?react"

const WebDAVIcon = (props: React.ComponentProps<typeof SvgIcon>) => (
  <SvgIcon {...props}>
    <WebDAVIconAsset />
  </SvgIcon>
)

const plugin: SourcePlugin<"webdav"> = {
  type: TYPE,
  name: "WebDAV",
  canSynchronize: true,
  Icon: WebDAVIcon,
  integration: {
    description: "Manage contents from WebDAV",
    Screen: function WebdavIntegrationScreen() {
      return (
        <ConnectorIntegrationScreen title="WebDAV" connectorType="webdav" />
      )
    },
  },
  LibrarySyncForm,
  ConnectorForm,
  UploadBookComponent: UploadBook,
  ...connectorSourceHooks(TYPE),
  useLibrarySyncInfo,
  useLinkInfo,
  useSignOut: useNoSignOut,
  DownloadBookComponent: DownloadBook,
}

export default plugin
