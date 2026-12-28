import { useLingui } from "@lingui/react/macro"
import { RssFeedRounded } from "@mui/icons-material"
import { PLUGIN_OPDS_TYPE } from "@oboku/shared"
import { connectorSourceHooks } from "../../plugins/common/connectorSourceHooks"
import { useNoSignOut } from "../../plugins/common/useNoSignOut"
import type { SourcePlugin } from "../../plugins/types"
import { ConnectorIntegrationScreen } from "../../../connectors/ConnectorIntegrationScreen"
import { LibrarySyncForm } from "./LibrarySyncForm"
import { ConnectorForm } from "./connectors/ConnectorForm"
import { DownloadBook } from "./DownloadBook"
import { useLinkInfo } from "./useLinkInfo"
import { useLibrarySyncInfo } from "./useLibrarySyncInfo"

export const plugin: SourcePlugin<"opds"> = {
  type: PLUGIN_OPDS_TYPE,
  name: "OPDS catalog",
  canSynchronize: true,
  Icon: RssFeedRounded,
  integration: {
    description:
      "Sync the free books of an OPDS catalog, like Komga or Calibre-Web",
    Screen: function OpdsCatalogIntegrationScreen() {
      const { t } = useLingui()

      return (
        <ConnectorIntegrationScreen
          title={t`OPDS catalogs`}
          connectorType="opds"
        />
      )
    },
  },
  LibrarySyncForm,
  ConnectorForm,
  DownloadBookComponent: DownloadBook,
  useLinkInfo,
  useLibrarySyncInfo,
  ...connectorSourceHooks(PLUGIN_OPDS_TYPE),
  useSignOut: useNoSignOut,
}
