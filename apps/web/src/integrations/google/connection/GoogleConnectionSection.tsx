import { msg } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { Typography } from "@mui/material"
import type { GoogleConnectionDto } from "@oboku/shared"
import { PageSection } from "../../../common/PageSection"
import { useConfig } from "../../../config/useConfig"
import {
  ConnectSection,
  ConnectionDetailsSection,
  ConnectionLoadErrorSection,
  DisconnectListItem,
} from "../../../connections/ConnectionSections"
import { useActiveProfileId } from "../../../profiles/active/activeProfileId"
import { useConnectGoogleAccount } from "./useConnectGoogleAccount"
import { useDisconnectGoogleAccount } from "./useDisconnectGoogleAccount"
import { useGoogleConnection } from "./useGoogleConnection"

const SECTION_TITLE = msg`Google account`

function ConnectGoogleAccount() {
  const activeProfileId = useActiveProfileId()
  const { i18n } = useLingui()
  const {
    mutate: connect,
    error,
    isPending,
  } = useConnectGoogleAccount({ meta: { suppressGlobalErrorToast: true } })

  return (
    <ConnectSection
      title={i18n._(SECTION_TITLE)}
      error={error}
      isPending={isPending}
      onConnect={function connectGoogleAccount() {
        connect({ profileId: activeProfileId })
      }}
    >
      <Typography>
        <Trans>
          Connect your Google account to let oboku's server keep access to the
          Google Drive books you added, so that it can reach them without this
          browser. It reaches only the files you picked or opened with oboku,
          never the rest of your Drive.
        </Trans>
      </Typography>
      <Typography color="text.secondary">
        <Trans>
          While connected, oboku stops opening Google's sign-in window whenever
          it needs your Drive.
        </Trans>
      </Typography>
    </ConnectSection>
  )
}

function ConnectedGoogleAccount({
  connection,
}: {
  connection: GoogleConnectionDto
}) {
  const activeProfileId = useActiveProfileId()
  const { mutate: disconnect } = useDisconnectGoogleAccount()
  const { t, i18n } = useLingui()

  return (
    <>
      <ConnectionDetailsSection
        title={i18n._(SECTION_TITLE)}
        accountName={connection.accountName}
        connectedAt={connection.connectedAt}
      />
      <PageSection title={t`Danger zone`} tone="danger">
        <DisconnectListItem
          label={t`Disconnect your Google account`}
          description={t`oboku's server forgets its access to your Drive`}
          confirmation={{
            title: t`Disconnect your Google account?`,
            message: t`oboku's server forgets its access to your Drive, and your books stay in your library. To connect again later, first remove oboku from the third-party apps of your Google Account.`,
          }}
          onDisconnect={function disconnectGoogleAccount() {
            disconnect({ profileId: activeProfileId })
          }}
        />
      </PageSection>
    </>
  )
}

function GoogleConnection() {
  const { data, error, isPending } = useGoogleConnection()
  const { i18n } = useLingui()

  if (isPending) return null

  if (!data) {
    return (
      <ConnectionLoadErrorSection title={i18n._(SECTION_TITLE)} error={error} />
    )
  }

  const { connection } = data

  return connection ? (
    <ConnectedGoogleAccount connection={connection} />
  ) : (
    <ConnectGoogleAccount />
  )
}

export function GoogleConnectionSection() {
  const { data: config } = useConfig()

  if (!config?.FEATURE_GOOGLE_CONNECTION_ENABLED) return null

  return <GoogleConnection />
}
