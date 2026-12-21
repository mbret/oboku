import { useLingui } from "@lingui/react/macro"
import type { UseLibrarySyncInfo } from "../types"

export const useLibrarySyncInfo: UseLibrarySyncInfo<"file"> = ({
  enabled,
  librarySync,
}) => {
  const { t } = useLingui()

  return {
    name: enabled && librarySync ? t`On device` : undefined,
  }
}
