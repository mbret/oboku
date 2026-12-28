import { msg } from "@lingui/core/macro"
import { UploadBook } from "./UploadBook"
import { SvgIcon } from "@mui/material"
import { LibrarySyncForm } from "./LibrarySyncForm"
import DropboxIconAsset from "../../../assets/dropbox.svg?react"
import { useRefreshMetadata } from "./useRefreshMetadata"
import { useSynchronize } from "./useSynchronize"
import type { SourcePlugin } from "../../plugins/types"
import { DropboxIntegrationScreen } from "../DropboxIntegrationScreen"
import { useSignOut } from "./useSignOut"
import { DownloadBook } from "./DownloadBook"
import { useFileIdLinkInfo as useLinkInfo } from "../../plugins/common/linkInfo"
import { useLibrarySyncInfo } from "./useLibrarySyncInfo"
import { UpsertFile } from "./UpsertFile"

const DropboxIcon = (props: React.ComponentProps<typeof SvgIcon>) => (
  <SvgIcon {...props}>
    <DropboxIconAsset />
  </SvgIcon>
)

export const plugin: SourcePlugin<"dropbox"> = {
  type: `dropbox`,
  name: msg`Dropbox`,
  canUpsertFile: true,
  Icon: DropboxIcon,
  integration: {
    description: msg`Manage contents from Dropbox`,
    Screen: DropboxIntegrationScreen,
  },
  UploadBookComponent: UploadBook,
  LibrarySyncForm,
  DownloadBookComponent: DownloadBook,
  UpsertFileComponent: UpsertFile,
  useLinkInfo,
  useLibrarySyncInfo,
  useRefreshMetadata,
  useSynchronize,
  canSynchronize: true,
  useSignOut,
}
