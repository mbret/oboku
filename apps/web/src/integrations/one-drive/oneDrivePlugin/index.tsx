import { msg } from "@lingui/core/macro"
import { PLUGIN_ONE_DRIVE_TYPE } from "@oboku/shared"
import OneDriveAsset from "../../../assets/Microsoft_OneDrive_Icon_2025_-_present.svg?react"
import type { SourcePlugin } from "../../plugins/types"
import { OneDriveIntegrationScreen } from "../OneDriveIntegrationScreen"
import { clearOneDriveSession } from "./auth/auth"
import { LibrarySyncForm } from "./sync/LibrarySyncForm"
import { DownloadBook } from "./DownloadBook"
import { Provider } from "./Provider"
import { UploadBook } from "./UploadBook"
import { UpsertFile } from "./UpsertFile"
import { useFileIdLinkInfo as useLinkInfo } from "../../plugins/common/linkInfo"
import { useRefreshMetadata } from "./useRefreshMetadata"
import { useSynchronize } from "./useSynchronize"
import { useLibrarySyncInfo } from "./useLibrarySyncInfo"
import { SvgIcon } from "@mui/material"

const OneDriveIcon = (props: React.ComponentProps<typeof SvgIcon>) => (
  <SvgIcon {...props}>
    <OneDriveAsset />
  </SvgIcon>
)

export const plugin: SourcePlugin<"one-drive"> = {
  canSynchronize: true,
  canUpsertFile: true,
  LibrarySyncForm,
  DownloadBookComponent: DownloadBook,
  Icon: OneDriveIcon,
  integration: {
    description: msg`Manage contents from Microsoft OneDrive`,
    Screen: OneDriveIntegrationScreen,
  },
  name: msg`OneDrive`,
  Provider,
  type: PLUGIN_ONE_DRIVE_TYPE,
  UploadBookComponent: UploadBook,
  UpsertFileComponent: UpsertFile,
  useLinkInfo,
  useRefreshMetadata,
  useSignOut: () => () => {
    void clearOneDriveSession()
  },
  useSynchronize,
  useLibrarySyncInfo,
}
