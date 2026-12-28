import { useLingui } from "@lingui/react/macro"
import { DnsRounded } from "@mui/icons-material"
import type { SourcePlugin } from "../../plugins/types"
import { ConnectorIntegrationScreen } from "../../../connectors/ConnectorIntegrationScreen"
import { TYPE } from "./constants"
import { LibrarySyncForm } from "./LibrarySyncForm"
import { ConnectorForm } from "./connectors/ConnectorForm"
import { DownloadBook } from "./DownloadBook"
import { UploadBook } from "./UploadBook"
import { useFilePathLinkInfo as useLinkInfo } from "../../plugins/common/linkInfo"
import { connectorSourceHooks } from "../../plugins/common/connectorSourceHooks"
import { useNoSignOut } from "../../plugins/common/useNoSignOut"
import { useLibrarySyncInfo } from "./useLibrarySyncInfo"

export const plugin: SourcePlugin<"server"> = {
  type: TYPE,
  name: "Server files",
  canSynchronize: true,
  Icon: DnsRounded,
  integration: {
    description: "Manage contents from your oboku server",
    Screen: function ServerIntegrationScreen() {
      const { t } = useLingui()

      return (
        <ConnectorIntegrationScreen
          title={t`Server files`}
          connectorType="server"
          maxConnectors={1}
        />
      )
    },
  },
  useLinkInfo,
  useLibrarySyncInfo,
  ...connectorSourceHooks(TYPE),
  useSignOut: useNoSignOut,
  UploadBookComponent: UploadBook,
  DownloadBookComponent: DownloadBook,
  LibrarySyncForm,
  ConnectorForm,
}
