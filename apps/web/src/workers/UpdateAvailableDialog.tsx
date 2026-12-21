import { Trans } from "@lingui/react/macro"
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Link,
} from "@mui/material"
import { links } from "@oboku/shared"
import { lock } from "../common/locks/utils"
import { sendMessageToServiceWorker } from "./communication/communication.web"
import { skipWaitingMessage } from "./communication/types.shared"

export const UpdateAvailableDialog = ({
  serviceWorker,
}: {
  serviceWorker?: ServiceWorker
}) => {
  const hasUpdate = !!serviceWorker

  if (import.meta.env.MODE === "development") return null

  return (
    <Dialog open={hasUpdate}>
      <DialogTitle>
        <Trans>A new version is here</Trans>
      </DialogTitle>
      <DialogContent>
        <DialogContentText>
          <Trans>
            A new version of the app is available. (
            <b>This action is mandatory right now until release</b>). See the
            full{" "}
            <Link href={links.changelog} target="_blank">
              changelog here.
            </Link>
          </Trans>
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button
          onClick={() => {
            if (!serviceWorker) return

            lock()

            sendMessageToServiceWorker(serviceWorker, skipWaitingMessage())
          }}
          color="primary"
          autoFocus
        >
          <Trans>Reload</Trans>
        </Button>
      </DialogActions>
    </Dialog>
  )
}
