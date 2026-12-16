import { useSynologyLibrarySyncInfo } from "../../common/useSynologyLibrarySyncInfo"
import type { UseLibrarySyncInfo } from "../../../plugins/types"

export const useLibrarySyncInfo: UseLibrarySyncInfo<"synology-file-station"> = (
  params,
) =>
  useSynologyLibrarySyncInfo({
    ...params,
    connectorType: "synology-file-station",
    name: "Synology File Station",
    scheme: "synology-file-station",
  })
