import { msg } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { Alert, Stack, Typography } from "@mui/material"
import type { ConnectableConnectorType } from "@oboku/shared"
import { showConfirmDialog } from "../../common/dialogs/presets"
import {
  ConnectSection,
  ConnectionDetailsSection,
  ConnectionLoadErrorSection,
  DisconnectListItem,
} from "../../connections/ConnectionSections"
import { useActiveProfileId } from "../../profiles/active/activeProfileId"
import { CONNECTOR_DETAILS } from "../connectorDetails"
import { useConnectConnector } from "./useConnectConnector"
import { useConnectorConnection } from "./useConnectorConnection"
import { useDisconnectConnector } from "./useDisconnectConnector"

const SECTION_TITLE = msg`Connection`

function ConnectConsentMessage() {
  return (
    <Stack spacing={1.5}>
      <Typography color="text.secondary">
        <Trans>
          oboku's server will keep this connector's password, so that your OPDS
          servers can serve its books. The server stores it encrypted, but
          unlike your other secrets, the server can read it.
        </Trans>
      </Typography>
      <Typography color="text.secondary">
        <Trans>
          The server sends the password only to this connector's server. If you
          edit the connector or its password, the server stops using it until
          you connect again.
        </Trans>
      </Typography>
      <Typography color="text.secondary">
        <Trans>
          To make the server forget the password, disconnect the connector.
        </Trans>
      </Typography>
    </Stack>
  )
}

function ConnectConnector({
  connectorId,
  connectorType,
  isConnectorChanged,
}: {
  connectorId: string
  connectorType: ConnectableConnectorType
  isConnectorChanged: boolean
}) {
  const activeProfileId = useActiveProfileId()
  const { t, i18n } = useLingui()
  const {
    mutate: connect,
    error,
    isPending,
  } = useConnectConnector(
    { type: connectorType },
    { meta: { suppressGlobalErrorToast: true } },
  )

  const confirmThenConnect = async () => {
    const confirmed = await showConfirmDialog({
      title: t`Connect this connector?`,
      message: <ConnectConsentMessage />,
      actions: [
        {
          title: t({
            message: "Connect",
            context: "give oboku's server access",
          }),
        },
      ],
    })

    if (!confirmed) return

    connect({ profileId: activeProfileId, connectorId })
  }

  return (
    <ConnectSection
      title={i18n._(SECTION_TITLE)}
      error={error}
      sourceName={i18n._(CONNECTOR_DETAILS[connectorType].label)}
      isPending={isPending}
      connectLabel={isConnectorChanged ? t`Connect again` : undefined}
      onConnect={confirmThenConnect}
    >
      {isConnectorChanged ? (
        <Alert severity="warning">
          <Trans>
            You changed this connector or its password after you connected it.
            oboku's server stopped using the password it keeps. Connect again to
            use the new settings.
          </Trans>
        </Alert>
      ) : (
        <Typography>
          <Trans>
            Connect this connector to let oboku's server keep its password, so
            that your OPDS servers can serve its books without this browser.
          </Trans>
        </Typography>
      )}
    </ConnectSection>
  )
}

export function ConnectorConnectionSection({
  connectorId,
  connectorType,
}: {
  connectorId: string
  connectorType: ConnectableConnectorType
}) {
  const { i18n } = useLingui()
  const {
    data: connection,
    error,
    isPending,
  } = useConnectorConnection({
    connectorId,
  })

  if (isPending) return null

  const hasConnectionsLoaded = connection !== undefined

  if (!hasConnectionsLoaded) {
    return (
      <ConnectionLoadErrorSection title={i18n._(SECTION_TITLE)} error={error} />
    )
  }

  return connection?.status === "connected" ? (
    <ConnectionDetailsSection
      title={i18n._(SECTION_TITLE)}
      connectedAt={connection.connectedAt}
    />
  ) : (
    <ConnectConnector
      connectorId={connectorId}
      connectorType={connectorType}
      isConnectorChanged={connection?.status === "connector-changed"}
    />
  )
}

export function DisconnectConnectorListItem({
  connectorId,
}: {
  connectorId: string
}) {
  const activeProfileId = useActiveProfileId()
  const { data: connection } = useConnectorConnection({ connectorId })
  const { mutate: disconnect } = useDisconnectConnector()
  const { t } = useLingui()

  if (!connection) return null

  return (
    <DisconnectListItem
      label={t`Disconnect this connector`}
      description={t`oboku's server forgets its password`}
      confirmation={{
        title: t`Disconnect this connector?`,
        message: t`oboku's server forgets this connector's password, and your OPDS servers stop serving its books. The connector stays in your settings.`,
      }}
      onDisconnect={function disconnectConnector() {
        disconnect({ profileId: activeProfileId, connectorId })
      }}
    />
  )
}
