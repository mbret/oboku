import { useLingui } from "@lingui/react/macro"
import { memo } from "react"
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
  useCloseWhenRemoved,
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
  const { t } = useLingui()
  const { value, isOpen, close } = useHistoryOverlay(secretActionDrawerOverlay)
  const secretId = value?.secretId
  const { data: secret } = useSecret(secretId)
  const { mutate: removeSecret } = useRemoveSecret({
    onSuccess: () => {
      notify("actionSuccess")
    },
  })
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"))

  useCloseWhenRemoved(secretActionDrawerOverlay, secret)

  return (
    <Drawer anchor={isMobile ? "bottom" : "left"} open={isOpen} onClose={close}>
      <List>
        <ListItemButton
          onClick={function updateSecret() {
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
          <ListItemText
            primary={t({ message: "Update", context: "edit a secret" })}
          />
        </ListItemButton>
      </List>
      <Divider />
      <List>
        <ListItemButton
          onClick={function confirmAndRemoveSecret() {
            const confirmed = confirm(
              t`Are you sure you want to remove this secret?`,
            )

            if (confirmed && secretId) {
              removeSecret(secretId)
            }
          }}
        >
          <ListItemIcon>
            <DeleteForeverRounded />
          </ListItemIcon>
          <ListItemText primary={t`Remove`} />
        </ListItemButton>
      </List>
    </Drawer>
  )
})
