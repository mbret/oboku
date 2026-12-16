import type { UseLibrarySyncInfo } from "../../plugins/types"
import { getLabelWithLocations } from "../../plugins/common/librarySyncLabel"

export const useLibrarySyncInfo: UseLibrarySyncInfo<"DRIVE"> = ({
  librarySync,
  enabled,
}) => {
  if (!librarySync || !enabled) {
    return {
      name: undefined,
    }
  }

  return {
    name: getLabelWithLocations("Google Drive", librarySync.data_v2 ?? {}),
  }
}
