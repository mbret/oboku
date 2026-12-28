/// <reference types="@types/gapi" />
/// <reference types="@types/gapi.client.drive-v3" />
/// <reference types="@types/google.accounts" />
/// <reference types="@types/google.picker" />
import { PLUGIN_NAME } from "./lib/constants"
import GoogleDriveAsset from "../../../assets/google-drive.svg?react"
import { SvgIcon } from "@mui/material"
import { UploadBook } from "./UploadBook"
import { LibrarySyncForm } from "./LibrarySyncForm"
import { SelectItem as SelectItemComponent } from "./SelectItem"
import { useLibrarySyncInfo } from "./useLibrarySyncInfo"
import { Provider } from "./Provider"
import { useRefreshMetadata } from "./useRefreshMetadata"
import { useSynchronize } from "./useSynchronize"
import type { SourcePlugin } from "../../plugins/types"
import { GoogleIntegrationScreen } from "../GoogleIntegrationScreen"
import { GoogleConnectionLostNotificationCard } from "../connection/GoogleConnectionLostNotificationCard"
import { DownloadBook } from "./DownloadBook"
import { useFileIdLinkInfo as useLinkInfo } from "../../plugins/common/linkInfo"
import { UpsertFile } from "./UpsertFile"
import { clearGoogleAccessToken } from "../auth"

const GoogleDriveIcon = (props: React.ComponentProps<typeof SvgIcon>) => (
  <SvgIcon {...props}>
    <GoogleDriveAsset />
  </SvgIcon>
)

export const plugin: SourcePlugin<"DRIVE"> = {
  type: `DRIVE`,
  name: PLUGIN_NAME,
  canUpsertFile: true,
  upsertPrunesVersionHistory: true,
  Icon: GoogleDriveIcon,
  integration: {
    description: "Manage contents from Google Drive",
    Screen: GoogleIntegrationScreen,
  },
  ConnectionLostNotificationCard: GoogleConnectionLostNotificationCard,
  UploadBookComponent: UploadBook,
  canSynchronize: true,
  DownloadBookComponent: DownloadBook,
  UpsertFileComponent: UpsertFile,
  LibrarySyncForm,
  SelectItemComponent,
  useLibrarySyncInfo,
  useLinkInfo,
  useRefreshMetadata,
  useSynchronize,
  useSignOut: function useGoogleDriveSignOut() {
    return clearGoogleAccessToken
  },
  Provider,
}
