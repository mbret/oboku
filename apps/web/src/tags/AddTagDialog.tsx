import { Trans, useLingui } from "@lingui/react/macro"
import { useEffect } from "react"
import Dialog from "@mui/material/Dialog"
import {
  Button,
  DialogActions,
  DialogContent,
  DialogTitle,
} from "@mui/material"
import { type SubmitHandler, useForm } from "react-hook-form"
import { signal, useSignalValue } from "reactjrx"
import { useCreateTag } from "./helpers"
import { ControlledTextField } from "../common/forms/ControlledTextField"
import { CancelButton } from "../common/forms/CancelButton"

type Inputs = {
  name: string
}

const FORM_ID = "new-tag-dialog"

const addTagDialogSignal = signal<{ open: boolean }>({
  key: "addTagDialogState",
  default: { open: false },
})

export const openAddTagDialog = () => {
  addTagDialogSignal.update({ open: true })
}

const closeAddTagDialog = () => {
  addTagDialogSignal.update({ open: false })
}

export function AddTagDialog() {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const { t } = useLingui()
  const { open } = useSignalValue(addTagDialogSignal)
  const { mutate: addTag } = useCreateTag()
  const { control, handleSubmit, setFocus, reset } = useForm<Inputs>({
    defaultValues: {
      name: "",
    },
  })

  const onSubmit: SubmitHandler<Inputs> = (data) => {
    closeAddTagDialog()
    if (data.name) {
      addTag({ name: data.name })
    }
  }

  useEffect(() => {
    void open

    reset()
  }, [open, reset])

  useEffect(() => {
    if (open) {
      setTimeout(() => {
        setFocus("name")
      })
    }
  }, [setFocus, open])

  return (
    <Dialog onClose={closeAddTagDialog} open={open}>
      <DialogTitle>
        <Trans>Create a new tag</Trans>
      </DialogTitle>
      <DialogContent>
        <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)}>
          <ControlledTextField
            name="name"
            control={control}
            rules={{ required: true }}
            label={t`Name`}
            type="text"
            fullWidth
            margin="normal"
          />
        </form>
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={closeAddTagDialog} />
        <Button type="submit" form={FORM_ID}>
          <Trans>Add</Trans>
        </Button>
      </DialogActions>
    </Dialog>
  )
}
