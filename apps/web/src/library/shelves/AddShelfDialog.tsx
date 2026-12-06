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
import { useCreateShelf } from "../../shelves/useCreateShelf"
import { CancelButton } from "../../common/forms/CancelButton"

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
  const { open } = useSignalValue(addShelfDialogSignal)
  const [name, setName] = useState("")
  const { mutate: addShelf } = useCreateShelf()

  const onInnerClose = () => {
    setName("")
    closeAddShelfDialog()
  }

  return (
    <Dialog onClose={onInnerClose} open={open}>
      <DialogTitle>Create a new collection</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          label="Name"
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
          Add
        </Button>
      </DialogActions>
    </Dialog>
  )
}
