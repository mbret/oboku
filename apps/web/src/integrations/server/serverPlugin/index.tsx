import { msg } from "@lingui/core/macro"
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
import { useRefreshMetadata } from "./useRefreshMetadata"
import { useLibrarySyncInfo } from "./useLibrarySyncInfo"
import { useSynchronize } from "./useSynchronize"

export const plugin: SourcePlugin<"server"> = {
  type: TYPE,
  name: msg`Server files`,
  canSynchronize: true,
  Icon: DnsRounded,
  integration: {
    description: msg`Manage contents from your oboku server`,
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
  useRefreshMetadata,
  useSynchronize,
  useSignOut: () => () => {},
  UploadBookComponent: UploadBook,
  DownloadBookComponent: DownloadBook,
  LibrarySyncForm,
  ConnectorForm,
}
