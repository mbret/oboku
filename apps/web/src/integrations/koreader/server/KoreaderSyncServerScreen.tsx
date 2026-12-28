import { msg } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { memo } from "react"
import {
  Alert,
  Button,
  Link,
  ListItem,
  ListItemButton,
  ListItemText,
  Stack,
  Typography,
} from "@mui/material"
import { Link as RouterLink } from "react-router"
import { ROUTES } from "../../../navigation/routes"
import { TopBarNavigation } from "../../../navigation/TopBarNavigation"
import { Page } from "../../../common/Page"
import { PageContainer } from "../../../common/PageContainer"
import { PageSection } from "../../../common/PageSection"
import { useConfig } from "../../../config/useConfig"
import { showConfirmDialog } from "../../../common/dialogs/presets"
import { TextField } from "../../../common/forms/TextField"
import { GeneratedPasswordField } from "../../../common/forms/GeneratedPasswordField"
import { useKoreaderSyncServer } from "./useKoreaderSyncServer"
import { useCreateKoreaderSyncServerPassword } from "./useCreateKoreaderSyncServerPassword"
import { useTurnOffKoreaderSyncServer } from "./useTurnOffKoreaderSyncServer"
import { shortDateTimeFormat } from "../../../common/date/dateTimeFormat"
import { formatDate } from "../../../i18n/format"

const SETUP_STEPS = [
  msg`In KOReader, open Tools > Progress sync > Custom sync server and enter the server above.`,
  msg`In the same Progress sync menu, tap Register / Login, enter the username and password above, then tap Login. Do not tap Register: the account already exists, it was created when you generated the password.`,
  msg`Still in Progress sync, turn on Automatically keep documents in sync: KOReader then pulls the position when a book opens and pushes it as you read. It is off by default, and KOReader then syncs only when you tap Push progress from this device now or Pull progress from other devices now.`,
  msg`Readest, CrossPoint and the other apps that support KOReader sync take the same three values in their KOReader sync settings.`,
  msg`Devices recognize a book only when they identify it the same way: keep the same document matching method (binary by default) on all of them.`,
]

export const KoreaderSyncServerScreen = memo(
  function KoreaderSyncServerScreen() {
    const { t, i18n } = useLingui()
    const { data: config } = useConfig()
    const { data: koreaderSyncServer } = useKoreaderSyncServer()
    const {
      mutate: createPassword,
      data: createdPassword,
      reset: forgetCreatedPassword,
      isPending: isCreatingPassword,
    } = useCreateKoreaderSyncServerPassword()
    const { mutate: turnOff } = useTurnOffKoreaderSyncServer()
    const passwordCreatedAt = koreaderSyncServer?.passwordCreatedAt
    const isEnabled = !!passwordCreatedAt
    const passwordCreatedDate = passwordCreatedAt
      ? formatDate(passwordCreatedAt, shortDateTimeFormat, i18n)
      : undefined

    const confirmThenCreatePassword = async () => {
      if (isEnabled) {
        const confirmed = await showConfirmDialog({
          title: t`Generate a new password?`,
          message: t`Devices signed in with the current password stop syncing until you sign them in again with the new one.`,
          actions: [{ title: t`Generate` }],
        })

        if (!confirmed) return
      }

      createPassword()
    }

    const confirmThenTurnOff = async () => {
      const confirmed = await showConfirmDialog({
        title: t`Turn off the KOReader sync server?`,
        message: t`Every device is signed out and the reading positions they synced are deleted.`,
        actions: [{ title: t`Turn off` }],
      })

      if (!confirmed) return

      turnOff(undefined, { onSuccess: forgetCreatedPassword })
    }

    return (
      <Page>
        <TopBarNavigation title={t`KOReader sync server`} />
        <PageContainer>
          <Stack spacing={2} sx={{ pt: 2 }}>
            <Typography>
              <Trans>
                oboku can be the sync server of KOReader, Readest, CrossPoint
                and the other apps that support KOReader sync: point them at
                oboku and they sync their reading position with each other
                through it.
              </Trans>
            </Typography>
            <Alert severity="info">
              <Trans>
                To sync your reading in oboku with them too, turn on{" "}
                <Link component={RouterLink} to={ROUTES.KOREADER_PROGRESS_SYNC}>
                  KOReader progress sync
                </Link>{" "}
                with this server.
              </Trans>
            </Alert>
          </Stack>
        </PageContainer>
        <PageContainer disableGutters>
          <PageSection variant="stack">
            <TextField
              label={t`Server`}
              value={config?.API_KOREADER_SYNC_SERVER_URL ?? ""}
              copyable
              fullWidth
              slotProps={{ input: { readOnly: true } }}
            />
            <TextField
              label={t`Username`}
              value={koreaderSyncServer?.username ?? ""}
              copyable
              fullWidth
              slotProps={{ input: { readOnly: true } }}
            />
            {createdPassword ? (
              <GeneratedPasswordField password={createdPassword.password} />
            ) : (
              <Typography variant="body2" color="textSecondary">
                {passwordCreatedDate
                  ? t`Password generated on ${passwordCreatedDate}. It cannot be shown again, generate a new one if you lost it.`
                  : t`Generate a password to turn the server on.`}
              </Typography>
            )}
            <Button
              variant="contained"
              loading={isCreatingPassword}
              onClick={confirmThenCreatePassword}
            >
              {isEnabled ? t`Generate a new password` : t`Generate a password`}
            </Button>
          </PageSection>
          <PageSection title={t`Set up a device`}>
            {SETUP_STEPS.map((step, index) => (
              <ListItem key={step.id}>
                <ListItemText primary={`${index + 1}. ${i18n._(step)}`} />
              </ListItem>
            ))}
          </PageSection>
          {isEnabled && (
            <PageSection title={t`Danger zone`} tone="danger">
              <ListItemButton onClick={confirmThenTurnOff}>
                <ListItemText
                  primary={t`Turn off the KOReader sync server`}
                  secondary={t`Signs every device out and deletes the reading positions they synced`}
                />
              </ListItemButton>
            </PageSection>
          )}
        </PageContainer>
      </Page>
    )
  },
)
