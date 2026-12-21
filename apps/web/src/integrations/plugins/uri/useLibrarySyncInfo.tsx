import { useLingui } from "@lingui/react/macro"
import type { UseLibrarySyncInfo } from "../types"

export const useLibrarySyncInfo: UseLibrarySyncInfo<"URI"> = ({
  librarySync,
  enabled,
}) => {
  const { t } = useLingui()

  if (!librarySync || !enabled) {
    return {
      name: undefined,
    }
  }

  return {
    name: librarySync.data_v2?.allowSelfSigned
      ? t`URL (self-signed allowed)`
      : t`URL`,
  }
}
