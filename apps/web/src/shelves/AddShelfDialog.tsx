import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import Dialog from "@mui/material/Dialog"
import {
  Button,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
} from "@mui/material"
import { signal, useSignalValue } from "reactjrx"
import { useCreateShelf } from "./useCreateShelf"
import { CancelButton } from "../common/forms/CancelButton"

const addShelfDialogSignal = signal<{ open: boolean }>({
  key: "addShelfDialogState",
  default: { open: false },
})

export const openAddShelfDialog = () => {
  addShelfDialogSignal.update({ open: true })
}

const closeAddShelfDialog = () => {
  addShelfDialogSignal.update({ open: false })
}

export function AddShelfDialog() {
  const { t } = useLingui()
  const { open } = useSignalValue(addShelfDialogSignal)
  const [name, setName] = useState("")
  const { mutate: addShelf } = useCreateShelf()

  const onInnerClose = () => {
    setName("")
    closeAddShelfDialog()
  }

  return (
    <Dialog onClose={onInnerClose} open={open}>
      <DialogTitle>
        <Trans>Create a new shelf</Trans>
      </DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          label={t`Name`}
          type="text"
          fullWidth
          margin="normal"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={onInnerClose} variant="outlined" />
        <Button
          onClick={() => {
            onInnerClose()
            if (name) {
              addShelf({ name })
            }
          }}
          color="primary"
        >
          <Trans>Add</Trans>
        </Button>
      </DialogActions>
    </Dialog>
  )
}
