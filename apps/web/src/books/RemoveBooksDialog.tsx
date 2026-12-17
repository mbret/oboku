import {
  Alert,
  AlertTitle,
  Button,
  Checkbox as MuiCheckbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Stack,
  styled,
  Typography,
} from "@mui/material"
import { useState } from "react"
import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { useHasBooksRemovableFromSource } from "./states"
import type { RemoveBookMode, RemoveBooksPayload } from "./useRemoveBooks"
import { CancelButton } from "../common/forms/CancelButton"

const RemoveBooksStack = styled(Stack)(({ theme }) => ({
  gap: theme.spacing(2),
}))

function RemoveBooksDialogContent({
  bookCount,
  removeFromSource,
  onRemoveFromSourceChange,
  canRemoveFromSource,
}: {
  bookCount: number
  removeFromSource: boolean
  onRemoveFromSourceChange: (value: boolean) => void
  canRemoveFromSource: boolean
}) {
  const { t } = useLingui()

  return (
    <RemoveBooksStack>
      <DialogContentText>
        {t`${plural(bookCount, {
          one: "You are about to remove this book from your library, are you sure ?",
          other:
            "You are about to remove # books from your library, are you sure ?",
        })}`}
      </DialogContentText>
      {canRemoveFromSource && (
        <Alert
          severity="error"
          variant="outlined"
          action={
            <MuiCheckbox
              checked={removeFromSource}
              color="error"
              onChange={(_, checked) => {
                onRemoveFromSourceChange(checked)
              }}
              slotProps={{
                input: {
                  "aria-label":
                    bookCount === 1
                      ? t`Also delete the original file from its source`
                      : t`Also delete the original files from their sources`,
                },
              }}
            />
          }
        >
          <AlertTitle>
            {bookCount === 1
              ? t`Permanently delete the original file from its source`
              : t`Permanently delete the original files from their sources`}
          </AlertTitle>
          <Typography variant="body2" color="error">
            <Trans>
              This only applies to books from a remote source and may remove the
              original files permanently.
            </Trans>
          </Typography>
        </Alert>
      )}
    </RemoveBooksStack>
  )
}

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
  const [removeFromSource, setRemoveFromSource] = useState(false)
  const { data: canRemoveFromSource } = useHasBooksRemovableFromSource({
    ids: bookIds,
  })
  const mode: RemoveBookMode =
    removeFromSource && canRemoveFromSource
      ? "library-and-source"
      : "library-only"

  return (
    <Dialog open transitionDuration={0} onClose={() => onCancel()}>
      <DialogTitle>
        {bookIds.length === 1 ? t`Delete a book` : t`Delete books`}
      </DialogTitle>
      <DialogContent>
        <RemoveBooksDialogContent
          bookCount={bookIds.length}
          removeFromSource={removeFromSource}
          onRemoveFromSourceChange={setRemoveFromSource}
          canRemoveFromSource={!!canRemoveFromSource}
        />
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={onCancel} variant="outlined" />
        <Button
          onClick={() =>
            onConfirm({
              bookIds,
              mode,
            })
          }
          color="primary"
          autoFocus
        >
          <Trans>Delete</Trans>
        </Button>
      </DialogActions>
    </Dialog>
  )
}
