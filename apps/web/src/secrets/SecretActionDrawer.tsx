import { memo, useEffect } from "react"
import List from "@mui/material/List"
import ListItemText from "@mui/material/ListItemText"
import { DeleteForeverRounded, EditRounded } from "@mui/icons-material"
import {
  Drawer,
  Divider,
  ListItemIcon,
  ListItemButton,
  useTheme,
  useMediaQuery,
} from "@mui/material"
import { z } from "zod"
import {
  defineHistoryOverlay,
  useHistoryOverlay,
} from "../navigation/historyOverlays"
import { setupSecretDialogSignal } from "./SetupSecretDialog"
import { useRemoveSecret } from "./useRemoveSecret"
import { notify } from "../notifications/toasts"
import { useSecret } from "./useSecret"

export const secretActionDrawerOverlay = defineHistoryOverlay(
  "secret-actions",
  z.object({ secretId: z.string() }),
)

export const SecretActionDrawer = memo(function SecretActionDrawer({
  masterKey,
}: {
  masterKey?: string
}) {
  const { value, isOpen, close } = useHistoryOverlay(secretActionDrawerOverlay)
  const secretId = value?.secretId
  const { data: secret } = useSecret(secretId)
  const isSecretRemoved = isOpen && secret === null
  const { mutate: removeSecret } = useRemoveSecret({
    onSuccess: () => {
      notify("actionSuccess")
    },
  })
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"))

  useEffect(
    function closeWhenSecretIsRemoved() {
      if (isSecretRemoved) close()
    },
    [isSecretRemoved, close],
  )

  return (
    <Drawer anchor={isMobile ? "bottom" : "left"} open={isOpen} onClose={close}>
      <List>
        <ListItemButton
          onClick={() => {
            close()
            setupSecretDialogSignal.update({
              openWith: secretId ?? "-1",
              masterKey,
            })
          }}
        >
          <ListItemIcon>
            <EditRounded />
          </ListItemIcon>
          <ListItemText primary="Update" />
        </ListItemButton>
      </List>
      <Divider />
      <List>
        <ListItemButton
          onClick={() => {
            const confirmed = confirm(
              "Are you sure you want to remove this secret?",
            )

            if (confirmed && secretId) {
              removeSecret(secretId)
            }
          }}
        >
          <ListItemIcon>
            <DeleteForeverRounded />
          </ListItemIcon>
          <ListItemText primary="Remove" />
        </ListItemButton>
      </List>
    </Drawer>
  )
})
