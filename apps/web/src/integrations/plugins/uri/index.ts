import { HttpRounded } from "@mui/icons-material"
import { TYPE } from "./constants"
import type { SourcePlugin } from "../types"
import { useNoSignOut } from "../common/useNoSignOut"
import { SelectItem } from "./SelectItem"
import { UploadBookComponent } from "./UploadBookComponent"
import { DownloadBook } from "./DownloadBook"
import { useRefreshMetadata } from "./useRefreshMetadata"
import { useSynchronize } from "./useSynchronize"
import { useLinkInfo } from "./useLinkInfo"
import { useLibrarySyncInfo } from "./useLibrarySyncInfo"

const plugin: SourcePlugin<"URI"> = {
  type: TYPE,
  name: "Web address",
  canSynchronize: false,
  Icon: HttpRounded,
  UploadBookComponent,
  SelectItemComponent: SelectItem,
  DownloadBookComponent: DownloadBook,
  useLinkInfo,
  useLibrarySyncInfo,
  useRefreshMetadata,
  useSynchronize,
  useSignOut: useNoSignOut,
}

export default plugin
