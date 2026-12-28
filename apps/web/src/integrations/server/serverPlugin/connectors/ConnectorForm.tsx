import { Trans } from "@lingui/react/macro"
import { Alert } from "@mui/material"
import { memo } from "react"
import { ConnectorForm as GenericConnectorForm } from "../../../../connectors/ConnectorForm"

export const ConnectorForm = memo(function ConnectorForm({
  onSubmitSuccess,
  children,
  connectorId,
}: {
  onSubmitSuccess: () => void
  children?: React.ReactNode
  connectorId?: string
}) {
  return (
    <GenericConnectorForm
      connectorId={connectorId}
      connectorType="server"
      onSubmitSuccess={onSubmitSuccess}
      topAlert={
        <Alert severity="info">
          <Trans>Use the credentials provided on the admin panel.</Trans>
        </Alert>
      }
    >
      {children}
    </GenericConnectorForm>
  )
})
