import { useSynologyLibrarySyncInfo } from "../../common/useSynologyLibrarySyncInfo"
import type { UseLibrarySyncInfo } from "../../../plugins/types"

export const useLibrarySyncInfo: UseLibrarySyncInfo<"synology-drive"> = (
  params,
) =>
  useSynologyLibrarySyncInfo({
    ...params,
    connectorType: "synology-drive",
    name: "Synology Drive",
    scheme: "synology",
  })
