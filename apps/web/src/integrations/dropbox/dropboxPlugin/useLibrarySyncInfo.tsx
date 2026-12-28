import { useLingui } from "@lingui/react/macro"
import type { UseLibrarySyncInfo } from "../../plugins/types"
import { getLabelWithLocations } from "../../plugins/common/librarySyncLabel"
import { PLUGIN_NAME } from "./constants"

export const useLibrarySyncInfo: UseLibrarySyncInfo<"dropbox"> = ({
  librarySync,
  enabled,
}) => {
  const { i18n } = useLingui()

  if (!librarySync || !enabled) {
    return {
      name: undefined,
    }
  }

  return {
    name: getLabelWithLocations(PLUGIN_NAME, librarySync.data_v2 ?? {}, i18n),
  }
}
