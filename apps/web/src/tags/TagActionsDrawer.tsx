import { Trans, useLingui } from "@lingui/react/macro"
import { useState, useEffect } from "react"
import Dialog from "@mui/material/Dialog"
import {
  DialogTitle,
  Drawer,
  List,
  ListItemText,
  ListItemIcon,
  DialogActions,
  Button,
  Divider,
  DialogContent,
  TextField,
  ListItemButton,
} from "@mui/material"
import {
  DeleteForeverRounded,
  EditRounded,
  LibraryAddRounded,
} from "@mui/icons-material"
import { useUpdateTag } from "./helpers"
import { useTag } from "./helpers"
import { useRemoveTag } from "./useRemoveTag"
import { useNavigate, generatePath } from "react-router"
import { ROUTES } from "../navigation/routes"
import { Checkbox } from "../common/Checkbox"
import { CancelButton } from "../common/forms/CancelButton"

export const TagActionsDrawer = ({
  openWith,
  onClose,
}: {
  openWith: string | undefined
  onClose: () => void
}) => {
  const { t } = useLingui()
  const { data: tag } = useTag(openWith)
  const { mutate: editTag } = useUpdateTag()
  const [isEditTagDialogOpenedWithId, setIsEditTagDialogOpenedWithId] =
    useState<string | undefined>(undefined)
  const { mutate: removeTag } = useRemoveTag()
  const navigate = useNavigate()

  return (
    <>
      <Drawer
        anchor="bottom"
        open={!!openWith}
        onClose={onClose}
        transitionDuration={0}
      >
        <List>
          <ListItemButton
            onClick={() => setIsEditTagDialogOpenedWithId(openWith)}
          >
            <ListItemIcon>
              <EditRounded />
            </ListItemIcon>
            <ListItemText primary={t`Rename`} />
          </ListItemButton>
          <ListItemButton
            onClick={() =>
              openWith &&
              editTag({ _id: openWith, isProtected: !tag?.isProtected })
            }
          >
            <ListItemIcon>
              <Checkbox selected={!!tag?.isProtected} />
            </ListItemIcon>
            <ListItemText
              primary={t`Mark as protected`}
              secondary={t`This will lock and hide books behind it. Use unlock features to display them`}
            />
          </ListItemButton>
          <ListItemButton
            onClick={() =>
              openWith &&
              editTag({ _id: openWith, isBlurEnabled: !tag?.isBlurEnabled })
            }
          >
            <ListItemIcon>
              <Checkbox selected={!!tag?.isBlurEnabled} />
            </ListItemIcon>
            <ListItemText
              primary={t`Blur covers`}
              secondary={t`Apply a blur filter on book covers. Useful for sensitive content`}
            />
          </ListItemButton>
          <ListItemButton
            onClick={() => {
              onClose()
              if (openWith) {
                navigate(generatePath(ROUTES.TAG_BOOKS, { id: openWith }))
              }
            }}
          >
            <ListItemIcon>
              <LibraryAddRounded />
            </ListItemIcon>
            <ListItemText primary={t`Manage books`} />
          </ListItemButton>
        </List>
        <Divider />
        <List>
          <ListItemButton
            onClick={() => {
              openWith && removeTag({ _id: openWith })
              onClose()
            }}
          >
            <ListItemIcon>
              <DeleteForeverRounded />
            </ListItemIcon>
            <ListItemText primary={t`Remove`} />
          </ListItemButton>
        </List>
      </Drawer>
      <EditTagDialog
        id={isEditTagDialogOpenedWithId}
        onClose={() => {
          setIsEditTagDialogOpenedWithId(undefined)
          onClose()
        }}
        open={!!isEditTagDialogOpenedWithId}
      />
    </>
  )
}

const EditTagDialog = ({
  onClose,
  open,
  id,
}: {
  open: boolean
  id: string | undefined
  onClose: () => void
}) => {
  const { t } = useLingui()
  const [name, setName] = useState("")
  const { data: tag } = useTag(id)
  const { name: tagName } = tag ?? {}
  const { mutate: editTag } = useUpdateTag()

  const onInnerClose = () => {
    setName("")
    onClose()
  }

  const onConfirm = (id: string, name: string) => {
    if (name) {
      editTag({ _id: id, name })
    }
  }

  useEffect(() => {
    void id

    setName((prev) => tagName || prev)
  }, [tagName, id])

  return (
    <Dialog onClose={onInnerClose} open={open}>
      <DialogTitle>
        <Trans>Tag: {tagName}</Trans>
      </DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          label={t`Name`}
          type="text"
          fullWidth
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={onInnerClose} variant="outlined" />
        <Button
          onClick={() => {
            onInnerClose()
            id && onConfirm(id, name)
          }}
          color="primary"
        >
          <Trans>Save</Trans>
        </Button>
      </DialogActions>
    </Dialog>
  )
}
