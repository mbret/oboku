import { Trans, useLingui } from "@lingui/react/macro"
import {
  Button,
  ListItem,
  ListItemButton,
  ListItemText,
  Stack,
} from "@mui/material"
import type { ReactNode } from "react"
import { PageSection } from "../common/PageSection"
import { showConfirmDialog } from "../common/dialogs/presets"
import { ErrorAlert } from "../errors/ErrorMessage"
import { CancelError } from "../errors/errors.shared"
import { shortDateTimeFormat } from "../common/date/dateTimeFormat"
import { formatDate } from "../i18n/format"

/**
 * What connecting does, then the last attempt's error and **Connect**. A
 * cancelled attempt (`CancelError`) shows no error.
 */
export function ConnectSection({
  title,
  children,
  error,
  sourceName,
  isPending,
  connectLabel,
  onConnect,
}: {
  title: string
  children: ReactNode
  error: unknown
  sourceName?: string
  isPending: boolean
  connectLabel?: string
  onConnect: () => void
}) {
  const hasConnectionFailed = !!error && !(error instanceof CancelError)

  return (
    <PageSection title={title} variant="stack">
      {children}
      {hasConnectionFailed && (
        <ErrorAlert error={error} sourceName={sourceName} />
      )}
      <Stack sx={{ alignItems: "flex-start" }}>
        <Button variant="contained" loading={isPending} onClick={onConnect}>
          {connectLabel ?? (
            <Trans context="give oboku's server access">Connect</Trans>
          )}
        </Button>
      </Stack>
    </PageSection>
  )
}

export function ConnectionLoadErrorSection({
  title,
  error,
}: {
  title: string
  error: unknown
}) {
  return (
    <PageSection title={title} variant="stack">
      <ErrorAlert error={error} />
    </PageSection>
  )
}

export function ConnectionDetailsSection({
  title,
  accountName,
  connectedAt,
}: {
  title: string
  accountName?: string
  connectedAt: string
}) {
  const { t, i18n } = useLingui()

  return (
    <PageSection title={title}>
      {accountName !== undefined && (
        <ListItem>
          <ListItemText primary={t`Connected as`} secondary={accountName} />
        </ListItem>
      )}
      <ListItem>
        <ListItemText
          primary={t({
            message: "Connected",
            context: "when oboku's server got access",
          })}
          secondary={formatDate(connectedAt, shortDateTimeFormat, i18n)}
        />
      </ListItem>
    </PageSection>
  )
}

/** Asks with `confirmation` before it calls `onDisconnect`. */
export function DisconnectListItem({
  label,
  description,
  confirmation,
  onDisconnect,
}: {
  label: string
  description: string
  confirmation: { title: string; message: string }
  onDisconnect: () => void
}) {
  const { t } = useLingui()
  const confirmThenDisconnect = async () => {
    const confirmed = await showConfirmDialog({
      ...confirmation,
      actions: [{ title: t`Disconnect` }],
    })

    if (!confirmed) return

    onDisconnect()
  }

  return (
    <ListItemButton onClick={confirmThenDisconnect}>
      <ListItemText primary={label} secondary={description} />
    </ListItemButton>
  )
}
