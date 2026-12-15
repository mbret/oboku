import { Alert } from "@mui/material"
import { memo } from "react"
import { ConnectorForm as GenericConnectorForm } from "../../../../connectors/ConnectorForm"
import { useTestSynologyFileStationConnection } from "../useTestSynologyFileStationConnection"

export const ConnectorForm = memo(function ConnectorForm({
  onSubmitSuccess,
  children,
  connectorId,
}: {
  onSubmitSuccess: () => void
  children?: React.ReactNode
  connectorId?: string
}) {
  const testConnection = useTestSynologyFileStationConnection()

  return (
    <GenericConnectorForm
      connectorId={connectorId}
      connectorType="synology-file-station"
      onSubmitSuccess={onSubmitSuccess}
      testConnection={testConnection}
      topAlert={
        <Alert severity="info">
          Synology connectors store your NAS URL, username, and a reference to a
          secret containing the password. Use an account that can open File
          Station.
        </Alert>
      }
    >
      {children}
    </GenericConnectorForm>
  )
})
