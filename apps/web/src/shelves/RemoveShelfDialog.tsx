import { Trans, useLingui } from "@lingui/react/macro"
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
  const { t } = useLingui()
  const [isStoreNotShelfDirectiveChecked, setIsStoreNotShelfDirectiveChecked] =
    useState(false)
  const { data: shelf } = useShelf({ id: shelfId })
  const { displayTitle } = useShelfComputedMetadata(shelf)
  const { data: isShelfCoveredByLibrarySync = false } =
    useIsShelfCoveredByLibrarySync(shelf)
  const dialogTitle = displayTitle
    ? t`Remove "${displayTitle}"?`
    : t`Remove shelf?`

  return (
    <Dialog open transitionDuration={0} onClose={onCancel}>
      <DialogTitle>{dialogTitle}</DialogTitle>
      <DialogContent>
        <DialogContentText>
          <Trans>Its books stay in your library.</Trans>
        </DialogContentText>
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
              label={t`Don't let library syncs add it back`}
            />
            <FormHelperText>
              <Trans>
                A library sync made this shelf from a folder or a feed, so its
                next run adds it back.
              </Trans>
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
          <Trans>Remove</Trans>
        </Button>
      </DialogActions>
    </Dialog>
  )
}
