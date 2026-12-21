import { useLingui } from "@lingui/react/macro"
import { TuneRounded } from "@mui/icons-material"
import { IconButton, styled, Tooltip } from "@mui/material"
import { useState } from "react"
import { ItemDirectivesDialog } from "./ItemDirectivesDialog"

const DirectivesIconButton = styled(IconButton)(
  function styleDirectivesIconButton({ theme }) {
    return { marginLeft: theme.spacing(0.5) }
  },
)

/** The button that opens the directives of a folder or a file in a tree view. */
export function ItemDirectivesButton({
  itemName,
  itemType,
  storedDirectives,
  onChange,
}: {
  itemName: string
  itemType: "file" | "folder"
  storedDirectives: ReadonlyArray<string>
  onChange: (directives: string[]) => void
}) {
  const { t } = useLingui()
  const [isDialogOpen, setIsDialogOpen] = useState(false)

  return (
    <>
      <Tooltip title={t`Directives`}>
        <DirectivesIconButton
          size="small"
          aria-label={t`Directives of ${itemName}`}
          onClick={function openDialog(event) {
            event.stopPropagation()
            setIsDialogOpen(true)
          }}
          onKeyDown={function keepActivationKeysOnButton(event) {
            // The tree item would take Enter to open the folder and Space to
            // tick it, and cancel the click of the button. The other keys
            // still move through the tree.
            const isActivationKey = event.key === "Enter" || event.key === " "

            if (isActivationKey) event.stopPropagation()
          }}
        >
          <TuneRounded fontSize="small" />
        </DirectivesIconButton>
      </Tooltip>
      {isDialogOpen ? (
        <ItemDirectivesDialog
          itemName={itemName}
          itemType={itemType}
          storedDirectives={storedDirectives}
          onClose={function closeDialog() {
            setIsDialogOpen(false)
          }}
          onApply={function applyDirectives(directives) {
            onChange(directives)
            setIsDialogOpen(false)
          }}
        />
      ) : null}
    </>
  )
}
