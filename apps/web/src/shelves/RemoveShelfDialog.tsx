import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormHelperText,
} from "@mui/material"
import { useState } from "react"
import { CancelButton } from "../common/forms/CancelButton"
import type { RemoveShelfVariables } from "./useRemoveShelf"
import { useIsShelfCoveredByLibrarySync } from "./useIsShelfCoveredByLibrarySync"
import { useShelf } from "./useShelf"
import { useShelfComputedMetadata } from "./useShelfComputedMetadata"

export function RemoveShelfDialog({
  shelfId,
  onCancel,
  onConfirm,
}: {
  shelfId: string
  onCancel: () => void
  onConfirm: (variables: RemoveShelfVariables) => void
}) {
  const [isStoreNotShelfDirectiveChecked, setIsStoreNotShelfDirectiveChecked] =
    useState(false)
  const { data: shelf } = useShelf({ id: shelfId })
  const { displayTitle } = useShelfComputedMetadata(shelf)
  const { data: isShelfCoveredByLibrarySync = false } =
    useIsShelfCoveredByLibrarySync(shelf)
  const dialogTitle = displayTitle
    ? `Remove "${displayTitle}"?`
    : "Remove shelf?"

  return (
    <Dialog open transitionDuration={0} onClose={onCancel}>
      <DialogTitle>{dialogTitle}</DialogTitle>
      <DialogContent>
        <DialogContentText>Its books stay in your library.</DialogContentText>
        {isShelfCoveredByLibrarySync && (
          <FormControl>
            <FormControlLabel
              control={
                <Checkbox
                  checked={isStoreNotShelfDirectiveChecked}
                  onChange={function toggleStoreNotShelfDirective(
                    _event,
                    checked,
                  ) {
                    setIsStoreNotShelfDirectiveChecked(checked)
                  }}
                />
              }
              label="Don't let library syncs add it back"
            />
            <FormHelperText>
              A library sync made this shelf from a folder or a feed, so its
              next run adds it back.
            </FormHelperText>
          </FormControl>
        )}
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={onCancel} variant="outlined" />
        <Button
          onClick={function confirmRemoval() {
            onConfirm({
              _id: shelfId,
              storeNotShelfDirective:
                isShelfCoveredByLibrarySync && isStoreNotShelfDirectiveChecked,
            })
          }}
          autoFocus
        >
          Remove
        </Button>
      </DialogActions>
    </Dialog>
  )
}
