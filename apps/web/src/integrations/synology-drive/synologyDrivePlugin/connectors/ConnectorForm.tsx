import { Alert } from "@mui/material"
import { memo } from "react"
import { ConnectorForm as GenericConnectorForm } from "../../../../connectors/ConnectorForm"
import { useTestSynologyDriveConnection } from "../useTestSynologyDriveConnection"

export const ConnectorForm = memo(function ConnectorForm({
  onSubmitSuccess,
  children,
  connectorId,
}: {
  onSubmitSuccess: () => void
  children?: React.ReactNode
  connectorId?: string
}) {
  const testConnection = useTestSynologyDriveConnection()

  return (
    <GenericConnectorForm
      connectorId={connectorId}
      connectorType="synology-drive"
      proxyThroughServerCaption="For a NAS that refuses requests from the browser (CORS). oboku's server sends the app's requests to your NAS and passes its answers on to you. They count towards your monthly download quota."
      onSubmitSuccess={onSubmitSuccess}
      testConnection={testConnection}
      topAlert={
        <Alert severity="info">
          Synology connectors store your NAS URL, username, and a reference to a
          secret containing the password.
        </Alert>
      }
    >
      {children}
    </GenericConnectorForm>
  )
})
