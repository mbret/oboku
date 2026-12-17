import { Trans, useLingui } from "@lingui/react/macro"
import {
  Button,
  Checkbox as MuiCheckbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  Stack,
  styled,
} from "@mui/material"
import { type ChangeEvent, useCallback, useState } from "react"
import { CancelButton } from "../../common/forms/CancelButton"

const BookFinishedStack = styled(Stack)(({ theme }) => ({
  gap: theme.spacing(2),
}))

type BookFinishedDialogProps = {
  onCancel: () => void
  onConfirm: (shouldDeleteDownloadFile: boolean) => void
}

type BookFinishedDialogContentProps = {
  deleteDownloadFile: boolean
  onDeleteDownloadFileChange: (event: ChangeEvent<HTMLInputElement>) => void
}

function BookFinishedDialogContent({
  deleteDownloadFile,
  onDeleteDownloadFileChange,
}: BookFinishedDialogContentProps) {
  const { t } = useLingui()

  return (
    <BookFinishedStack>
      <DialogContentText>
        <Trans>You reached the end of this book.</Trans>
      </DialogContentText>
      <FormControlLabel
        control={
          <MuiCheckbox
            checked={deleteDownloadFile}
            onChange={onDeleteDownloadFileChange}
          />
        }
        label={t`Delete the downloaded file from this device`}
      />
    </BookFinishedStack>
  )
}

export function BookFinishedDialog({
  onCancel,
  onConfirm,
}: BookFinishedDialogProps) {
  const [deleteDownloadFile, setDeleteDownloadFile] = useState(false)

  const handleDeleteDownloadFileChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      setDeleteDownloadFile(event.target.checked)
    },
    [],
  )

  const handleClose = useCallback(
    (_event: unknown, reason?: "backdropClick" | "escapeKeyDown") => {
      if (reason === "escapeKeyDown") return
      if (reason === "backdropClick") return

      onCancel()
    },
    [onCancel],
  )

  return (
    <Dialog open transitionDuration={0} onClose={handleClose}>
      <DialogTitle>
        <Trans>Book finished</Trans>
      </DialogTitle>
      <DialogContent>
        <BookFinishedDialogContent
          deleteDownloadFile={deleteDownloadFile}
          onDeleteDownloadFileChange={handleDeleteDownloadFileChange}
        />
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={onCancel} />
        <Button
          onClick={() => {
            onConfirm(deleteDownloadFile)
          }}
          autoFocus
        >
          <Trans>Close</Trans>
        </Button>
      </DialogActions>
    </Dialog>
  )
}
