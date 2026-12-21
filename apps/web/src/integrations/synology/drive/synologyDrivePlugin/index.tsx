import { msg } from "@lingui/core/macro"
import { SvgIcon } from "@mui/material"
import { PLUGIN_SYNOLOGY_DRIVE_TYPE } from "@oboku/shared"
import type { SourcePlugin } from "../../../plugins/types"
import { SynologyDriveIntegrationScreen } from "../SynologyDriveIntegrationScreen"
import { UploadBook } from "./UploadBook"
import { useRefreshMetadata } from "./useRefreshMetadata"
import { DownloadBook } from "./DownloadBook"
import { LibrarySyncForm } from "./LibrarySyncForm"
import { ConnectorForm } from "./connectors/ConnectorForm"
import { useSynchronize } from "./useSynchronize"
import { useFileIdLinkInfo as useLinkInfo } from "../../../plugins/common/linkInfo"
import iconSynologyDrive from "../../../../assets/icon_synology_drive_01.png"
import { useLibrarySyncInfo } from "./useLibrarySyncInfo"

const SynologyDriveIcon = (props: React.ComponentProps<typeof SvgIcon>) => (
  <SvgIcon {...props}>
    <image href={iconSynologyDrive} width="100%" height="100%" />
  </SvgIcon>
)

export const plugin: SourcePlugin<"synology-drive"> = {
  type: PLUGIN_SYNOLOGY_DRIVE_TYPE,
  name: msg`Synology Drive`,
  canSynchronize: true,
  Icon: SynologyDriveIcon,
  integration: {
    description: msg`Browse a Synology Drive library and add books by stable file id`,
    Screen: SynologyDriveIntegrationScreen,
  },
  UploadBookComponent: UploadBook,
  DownloadBookComponent: DownloadBook,
  LibrarySyncForm,
  ConnectorForm,
  useLinkInfo,
  useLibrarySyncInfo,
  useRefreshMetadata,
  useSynchronize,
  useSignOut: function useSynologyDriveSignOut() {
    return function leaveSessionsToResetSessionQueries() {}
  },
}
