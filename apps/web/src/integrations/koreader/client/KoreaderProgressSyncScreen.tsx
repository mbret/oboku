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
  styled,
  Typography,
} from "@mui/material"
import { isHttpUrl, type KoreaderSyncConnectionDto } from "@oboku/shared"
import { useForm } from "react-hook-form"
import { Link as RouterLink } from "react-router"
import { TopBarNavigation } from "../../../navigation/TopBarNavigation"
import { ROUTES } from "../../../navigation/routes"
import { Page } from "../../../common/Page"
import { PageContainer } from "../../../common/PageContainer"
import { PageSection } from "../../../common/PageSection"
import { ControlledTextField } from "../../../common/forms/ControlledTextField"
import { showConfirmDialog } from "../../../common/dialogs/presets"
import { ErrorAlert } from "../../../errors/ErrorMessage"
import { useConfig } from "../../../config/useConfig"
import { useKoreaderSyncServer } from "../server/useKoreaderSyncServer"
import { useKoreaderSyncConnection } from "./useKoreaderSyncConnection"
import { useConnectKoreaderSyncServer } from "./useConnectKoreaderSyncServer"
import { useDisconnectKoreaderSyncServer } from "./useDisconnectKoreaderSyncServer"
import { shortDateTimeFormat } from "../../../common/date/dateTimeFormat"
import { formatDate } from "../../../i18n/format"

const SubmitButtonStack = styled(Stack)(function styleSubmitButtonStack({
  theme,
}) {
  return {
    padding: theme.spacing(0, 2, 2),
  }
})

type ConnectionFormValues = {
  serverUrl: string
  username: string
  password: string
}

const ObokuSyncServerShortcut = memo(function ObokuSyncServerShortcut({
  onUse,
}: {
  onUse: (values: Pick<ConnectionFormValues, "serverUrl" | "username">) => void
}) {
  const { data: config } = useConfig()
  const { data: koreaderSyncServer } = useKoreaderSyncServer()
  const isObokuSyncServerOn = !!koreaderSyncServer?.passwordCreatedAt

  if (!isObokuSyncServerOn) {
    return (
      <Alert severity="info">
        <Trans>
          To sync with the KOReader devices that use oboku as their server, turn
          on the{" "}
          <Link component={RouterLink} to={ROUTES.KOREADER_SYNC_SERVER}>
            KOReader sync server
          </Link>{" "}
          first.
        </Trans>
      </Alert>
    )
  }

  return (
    <Alert
      severity="info"
      action={
        <Button
          color="inherit"
          size="small"
          sx={{ whiteSpace: "nowrap" }}
          onClick={function applyObokuSyncServer() {
            onUse({
              serverUrl: config?.API_KOREADER_SYNC_SERVER_URL ?? "",
              username: koreaderSyncServer.username,
            })
          }}
        >
          <Trans>Use it</Trans>
        </Button>
      }
    >
      <Trans>
        oboku's own sync server is on. To sync with the devices that use it, use
        it here too, with the password you generated for them.
      </Trans>
    </Alert>
  )
})

const ConnectionForm = memo(function ConnectionForm() {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const { t } = useLingui()
  const {
    mutate: connect,
    error,
    isPending,
  } = useConnectKoreaderSyncServer({
    meta: { suppressGlobalErrorToast: true },
  })
  const {
    control,
    handleSubmit,
    setValue,
    formState: { isValid },
  } = useForm<ConnectionFormValues>({
    mode: "onChange",
    defaultValues: { serverUrl: "", username: "", password: "" },
  })

  return (
    <>
      <PageContainer>
        <Stack spacing={2} sx={{ pt: 2 }}>
          <Typography>
            <Trans>
              oboku's reader can sync its reading position through a KOReader
              sync server, like KOReader, Readest or CrossPoint do. Use the
              server and account your devices use.
            </Trans>
          </Typography>
          <ObokuSyncServerShortcut
            onUse={function fillInObokuSyncServer({ serverUrl, username }) {
              setValue("serverUrl", serverUrl, { shouldValidate: true })
              setValue("username", username, { shouldValidate: true })
            }}
          />
        </Stack>
      </PageContainer>
      <PageContainer disableGutters>
        <form
          onSubmit={handleSubmit(function connectWithFormValues(values) {
            connect(values)
          })}
        >
          <PageSection variant="stack">
            <ControlledTextField
              control={control}
              name="serverUrl"
              label={t`Server`}
              placeholder="https://sync.koreader.rocks"
              fullWidth
              rules={{
                required: true,
                validate: function validateServerUrl(value) {
                  return (
                    isHttpUrl(value) ||
                    t`Enter an address starting with http:// or https://`
                  )
                },
              }}
            />
            <ControlledTextField
              control={control}
              name="username"
              label={t`Username`}
              autoComplete="username"
              fullWidth
              rules={{ required: true }}
            />
            <ControlledTextField
              control={control}
              name="password"
              label={t`Password`}
              type="password"
              autoComplete="current-password"
              fullWidth
              rules={{ required: true }}
            />
            {!!error && <ErrorAlert error={error} />}
          </PageSection>
          <SubmitButtonStack>
            <Button
              type="submit"
              variant="contained"
              loading={isPending}
              disabled={!isValid}
            >
              <Trans>Turn on</Trans>
            </Button>
          </SubmitButtonStack>
        </form>
      </PageContainer>
    </>
  )
})

const ConnectionDetails = memo(function ConnectionDetails({
  connection,
}: {
  connection: KoreaderSyncConnectionDto
}) {
  const { t, i18n } = useLingui()
  const { mutate: disconnect } = useDisconnectKoreaderSyncServer()

  const confirmThenDisconnect = async () => {
    const confirmed = await showConfirmDialog({
      title: t`Turn off progress sync?`,
      message: t`oboku's reader stops syncing with this server. The reading positions already on it stay there.`,
      actions: [{ title: t`Turn off` }],
    })

    if (!confirmed) return

    disconnect()
  }

  return (
    <PageContainer disableGutters>
      <PageSection title={t`Syncing with`}>
        <ListItem>
          <ListItemText primary={t`Server`} secondary={connection.serverUrl} />
        </ListItem>
        <ListItem>
          <ListItemText primary={t`Username`} secondary={connection.username} />
        </ListItem>
        <ListItem>
          <ListItemText
            primary={t`Turned on`}
            secondary={formatDate(
              connection.connectedAt,
              shortDateTimeFormat,
              i18n,
            )}
          />
        </ListItem>
      </PageSection>
      <PageSection title={t`Danger zone`} tone="danger">
        <ListItemButton onClick={confirmThenDisconnect}>
          <ListItemText
            primary={t`Turn off progress sync`}
            secondary={t`oboku's reader stops syncing with this server`}
          />
        </ListItemButton>
      </PageSection>
    </PageContainer>
  )
})

export const KoreaderProgressSyncScreen = memo(
  function KoreaderProgressSyncScreen() {
    const { t } = useLingui()
    const { data, isPending } = useKoreaderSyncConnection()
    const connection = data?.connection

    return (
      <Page>
        <TopBarNavigation title={t`KOReader progress sync`} />
        {!isPending &&
          (connection ? (
            <ConnectionDetails connection={connection} />
          ) : (
            <ConnectionForm />
          ))}
      </Page>
    )
  },
)
