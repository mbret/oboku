import type { UseLibrarySyncInfo } from "../../plugins/types"
import { getLabelWithLocations } from "../../plugins/common/librarySyncLabel"
import { ONE_DRIVE_PLUGIN_NAME } from "./constants"

export const useLibrarySyncInfo: UseLibrarySyncInfo<"one-drive"> = ({
  librarySync,
  enabled,
}) => {
  if (!librarySync || !enabled) {
    return {
      name: undefined,
    }
  }

  return {
    name: getLabelWithLocations(
      ONE_DRIVE_PLUGIN_NAME,
      librarySync.data_v2 ?? {},
    ),
  }
}
