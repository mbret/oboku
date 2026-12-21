import { useLingui } from "@lingui/react/macro"
import type { SourcePlugin } from "../types"
import { WebAddressDialog } from "./WebAddressDialog"

export const SelectItem: NonNullable<
  SourcePlugin<"URI">["SelectItemComponent"]
> = ({ open, currentLinkData, onClose }) => {
  const { t } = useLingui()

  if (!open) return null

  return (
    <WebAddressDialog
      title={t`Web address`}
      initialLinkData={currentLinkData}
      onCancel={function keepBookFile() {
        onClose()
      }}
      onConfirm={function replaceBookFile(data) {
        onClose(undefined, { data })
      }}
    />
  )
}
