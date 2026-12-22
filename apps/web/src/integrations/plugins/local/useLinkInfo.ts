import { useLingui } from "@lingui/react/macro"
import type { UseLinkInfo } from "../types"

export const useLinkInfo: UseLinkInfo = ({ enabled }) => {
  const { t } = useLingui()

  return {
    data: {
      label: enabled ? t`On this device` : undefined,
    },
  }
}
