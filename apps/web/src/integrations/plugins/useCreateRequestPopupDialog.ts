import { t } from "@lingui/core/macro"
import { useCallback } from "react"
import { showConfirmDialog } from "../../common/dialogs/presets"

export const useCreateRequestPopupDialog = () => {
  return useCallback(
    ({ name }: { name: string }) =>
      () =>
        showConfirmDialog({
          title: t`${name} requires some actions`,
          message: t`To proceed, ${name} requires some action from you which involve opening a popup`,
        }),
    [],
  )
}
