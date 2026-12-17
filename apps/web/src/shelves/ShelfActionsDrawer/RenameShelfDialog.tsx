import { Trans, useLingui } from "@lingui/react/macro"
import {
  DialogContent,
  DialogTitle,
  Dialog,
  TextField,
  DialogActions,
  Button,
} from "@mui/material"
import { useEffect, useState } from "react"
import { z } from "zod"
import { getShelfComputedMetadata } from "../getShelfComputedMetadata"
import { useShelfIncrementalModify } from "../useShelfIncrementalModify"
import { useShelf } from "../useShelf"
import { CancelButton } from "../../common/forms/CancelButton"
import {
  defineHistoryOverlay,
  useHistoryOverlay,
} from "../../navigation/historyOverlays"

export const renameShelfDialogOverlay = defineHistoryOverlay(
  "rename-shelf",
  z.object({ shelfId: z.string() }),
)

export function RenameShelfDialog() {
  const { t } = useLingui()
  const { value, close } = useHistoryOverlay(renameShelfDialogOverlay)
  const openWith = value?.shelfId
  const [name, setName] = useState("")
  const { data: shelf } = useShelf({
    id: openWith,
  })
  const { mutate: editShelf } = useShelfIncrementalModify()

  const onInnerClose = () => {
    setName("")
    close()
  }

  const onConfirm = (id: string, name: string) => {
    if (name) {
      editShelf({ _id: id, name })
    }
  }

  const title = getShelfComputedMetadata(shelf)?.title

  useEffect(() => {
    void openWith

    setName((prev) => title || prev)
  }, [title, openWith])

  return (
    <Dialog onClose={onInnerClose} open={!!openWith}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          label={t`Name`}
          type="text"
          margin="normal"
          fullWidth
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={onInnerClose} />
        <Button
          onClick={() => {
            onInnerClose()
            openWith && onConfirm(openWith, name)
          }}
        >
          <Trans>Save</Trans>
        </Button>
      </DialogActions>
    </Dialog>
  )
}
