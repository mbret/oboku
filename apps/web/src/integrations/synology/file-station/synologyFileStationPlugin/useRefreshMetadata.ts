import type { SourcePlugin } from "../../../plugins/types"
import { createConnectorRefreshMetadata } from "../../../plugins/common/createConnectorRefreshMetadata"

export const useRefreshMetadata: SourcePlugin<"synology-file-station">["useRefreshMetadata"] =
  createConnectorRefreshMetadata("synology-file-station")
