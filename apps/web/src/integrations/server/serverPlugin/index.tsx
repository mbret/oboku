import { DnsRounded } from "@mui/icons-material"
import type { SourcePlugin } from "../../plugins/types"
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
  name: "Server files",
  canSynchronize: true,
  Icon: DnsRounded,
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
