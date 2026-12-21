import { Trans } from "@lingui/react/macro"
import { Alert } from "@mui/material"
import { ConnectorForm } from "../../../connectors/ConnectorForm"
import type { ConnectorFormProps } from "../../plugins/types"
import type { SynologySessionSource } from "./useWithSynologySession"
import { useTestSynologyConnection } from "./useTestSynologyConnection"

export function SynologyConnectorForm({
  appName,
  children,
  connectorId,
  onSubmitSuccess,
  sessionSource,
}: ConnectorFormProps & {
  /** The Synology app that the account of the connector must be able to open. */
  appName: string
  sessionSource: SynologySessionSource
}) {
  const testConnection = useTestSynologyConnection(sessionSource.signIn)

  return (
    <ConnectorForm
      connectorId={connectorId}
      connectorType={sessionSource.connectorType}
      onSubmitSuccess={onSubmitSuccess}
      testConnection={testConnection}
      topAlert={
        <Alert severity="info">
          <Trans>
            Synology connectors store your NAS URL, username, and a reference to
            a secret containing the password. Use an account that can open{" "}
            {appName}.
          </Trans>
        </Alert>
      }
    >
      {children}
    </ConnectorForm>
  )
}
