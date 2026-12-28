import { Trans, useLingui } from "@lingui/react/macro"
import { Alert } from "@mui/material"
import { memo } from "react"
import { ConnectorForm as GenericConnectorForm } from "../../../../connectors/ConnectorForm"
import { testKoofrConnection } from "../testKoofrConnection"

export const ConnectorForm = memo(function ConnectorForm({
  onSubmitSuccess,
  children,
  connectorId,
}: {
  onSubmitSuccess: () => void
  children?: React.ReactNode
  connectorId?: string
}) {
  const { t } = useLingui()

  return (
    <GenericConnectorForm
      connectorId={connectorId}
      connectorType="koofr"
      onSubmitSuccess={onSubmitSuccess}
      usernameFieldLabel={t`Email`}
      passwordFieldLabel={t`App password secret`}
      testConnection={testKoofrConnection}
      topAlert={
        <Alert severity="info">
          <Trans>
            Sign in with the email of your Koofr account and an app password. To
            create one in Koofr, open Preferences, then Password, then App
            passwords. Save the app password as a secret in oboku.
          </Trans>
        </Alert>
      }
    >
      {children}
    </GenericConnectorForm>
  )
})
