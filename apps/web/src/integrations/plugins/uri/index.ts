import { msg } from "@lingui/core/macro"
import { HttpRounded } from "@mui/icons-material"
import { TYPE } from "./constants"
import type { SourcePlugin } from "../types"
import { SelectItem } from "./SelectItem"
import { UploadBookComponent } from "./UploadBookComponent"
import { DownloadBook } from "./DownloadBook"
import { useRefreshMetadata } from "./useRefreshMetadata"
import { useSynchronize } from "./useSynchronize"
import { useLinkInfo } from "./useLinkInfo"
import { useLibrarySyncInfo } from "./useLibrarySyncInfo"

const plugin: SourcePlugin<"URI"> = {
  type: TYPE,
  name: msg`Web address`,
  canSynchronize: false,
  Icon: HttpRounded,
  UploadBookComponent,
  SelectItemComponent: SelectItem,
  DownloadBookComponent: DownloadBook,
  useLinkInfo,
  useLibrarySyncInfo,
  useRefreshMetadata,
  useSynchronize,
  useSignOut: () => () => {},
}

export default plugin
