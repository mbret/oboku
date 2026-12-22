import { msg } from "@lingui/core/macro"
import { SvgIcon } from "@mui/material"
import { PLUGIN_SYNOLOGY_FILE_STATION_TYPE } from "@oboku/shared"
import type { SourcePlugin } from "../../../plugins/types"
import { SynologyFileStationIntegrationScreen } from "../SynologyFileStationIntegrationScreen"
import { useFilePathLinkInfo as useLinkInfo } from "../../../plugins/common/linkInfo"
import iconSynologyFileStation from "../../../../assets/icon_synology_file_station.png"
import { ConnectorForm } from "./connectors/ConnectorForm"
import { DownloadBook } from "./DownloadBook"
import { LibrarySyncForm } from "./LibrarySyncForm"
import { UploadBook } from "./UploadBook"
import { useLibrarySyncInfo } from "./useLibrarySyncInfo"
import { useRefreshMetadata } from "./useRefreshMetadata"
import { useSynchronize } from "./useSynchronize"

const SynologyFileStationIcon = (
  props: React.ComponentProps<typeof SvgIcon>,
) => (
  <SvgIcon {...props}>
    <image href={iconSynologyFileStation} width="100%" height="100%" />
  </SvgIcon>
)

export const plugin: SourcePlugin<"synology-file-station"> = {
  type: PLUGIN_SYNOLOGY_FILE_STATION_TYPE,
  name: msg`Synology File Station`,
  canSynchronize: true,
  Icon: SynologyFileStationIcon,
  integration: {
    description: msg`Browse the shared folders of a Synology NAS and add books by path`,
    Screen: SynologyFileStationIntegrationScreen,
  },
  UploadBookComponent: UploadBook,
  DownloadBookComponent: DownloadBook,
  LibrarySyncForm,
  ConnectorForm,
  useLinkInfo,
  useLibrarySyncInfo,
  useRefreshMetadata,
  useSynchronize,
  useSignOut: function useSynologyFileStationSignOut() {
    return function leaveSessionsToResetSessionQueries() {}
  },
}
