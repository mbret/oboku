import type { SourcePlugin } from "../../plugins/types"
import { ConnectorIntegrationScreen } from "../../../connectors/ConnectorIntegrationScreen"
import { ConnectorConnectionLostNotificationCard } from "../../../connectors/connection/ConnectorConnectionLostNotificationCard"
import { TYPE } from "./constants"
import { LibrarySyncForm } from "./LibrarySyncForm"
import { useSynchronize } from "./useSynchronize"
import { useLibrarySyncInfo } from "./useLibrarySyncInfo"
import { useRefreshMetadata } from "./useRefreshMetadata"
import { DownloadBook } from "./DownloadBook"
import { UploadBook } from "./UploadBook"
import { ConnectorForm } from "./connectors/ConnectorForm"
import { useFilePathLinkInfo as useLinkInfo } from "../../plugins/common/linkInfo"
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
  ConnectionLostNotificationCard:
    function WebdavConnectionLostNotificationCard({ notification }) {
      return (
        <ConnectorConnectionLostNotificationCard
          notification={notification}
          connectorType="webdav"
        />
      )
    },
  LibrarySyncForm,
  ConnectorForm,
  UploadBookComponent: UploadBook,
  useSynchronize,
  useLibrarySyncInfo,
  useLinkInfo,
  useRefreshMetadata,
  useSignOut: () => () => {},
  DownloadBookComponent: DownloadBook,
}

export default plugin
