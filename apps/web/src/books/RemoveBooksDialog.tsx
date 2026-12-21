import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from "@mui/material"
import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import type { RemoveBooksPayload } from "./useRemoveBooks"
import { CancelButton } from "../common/forms/CancelButton"

export function RemoveBooksDialog({
  bookIds,
  onCancel,
  onConfirm,
}: {
  bookIds: readonly string[]
  onCancel: () => void
  onConfirm: (payload: RemoveBooksPayload) => void
}) {
  const { t } = useLingui()
  const bookCount = bookIds.length

  return (
    <Dialog open transitionDuration={0} onClose={() => onCancel()}>
      <DialogTitle>
        {bookCount === 1 ? t`Delete a book` : t`Delete books`}
      </DialogTitle>
      <DialogContent>
        <DialogContentText>
          {t`${plural(bookCount, {
            one: "This removes the book from your library, with its reading progress, bookmarks, highlights and notes. You cannot undo this.",
            other:
              "This removes # books from your library, with their reading progress, bookmarks, highlights and notes. You cannot undo this.",
          })}`}
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={onCancel} variant="outlined" />
        <Button
          onClick={() =>
            onConfirm({
              bookIds,
            })
          }
          color="error"
          autoFocus
        >
          <Trans>Delete</Trans>
        </Button>
      </DialogActions>
    </Dialog>
  )
}
