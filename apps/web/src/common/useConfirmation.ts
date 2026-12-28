import { useLingui } from "@lingui/react/macro"

export const useConfirmation = () => {
  const { t } = useLingui()

  return function confirm() {
    return window.confirm(t`Are you sure?`)
  }
}
