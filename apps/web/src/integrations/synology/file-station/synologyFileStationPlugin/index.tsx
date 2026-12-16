import { SvgIcon } from "@mui/material"
import { PLUGIN_SYNOLOGY_FILE_STATION_TYPE } from "@oboku/shared"
import { useUnsupportedRemoveResource } from "../../../plugins/common/useUnsupportedRemoveResource"
import type { SourcePlugin } from "../../../plugins/types"
import { useFilePathLinkInfo as useLinkInfo } from "../../../plugins/common/linkInfo"
import iconSynologyFileStation from "../../../../assets/icon_synology_file_station.png"
import { clearSynologyFileStationSession } from "./auth"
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
  name: "Synology File Station",
  canSynchronize: true,
  canRemoveResource: false,
  Icon: SynologyFileStationIcon,
  UploadBookComponent: UploadBook,
  DownloadBookComponent: DownloadBook,
  LibrarySyncForm,
  ConnectorForm,
  useLinkInfo,
  useLibrarySyncInfo,
  useRefreshMetadata,
  useSynchronize,
  useRemoveResource: useUnsupportedRemoveResource,
  useSignOut: function useSynologyFileStationSignOut() {
    return clearSynologyFileStationSession
  },
}
