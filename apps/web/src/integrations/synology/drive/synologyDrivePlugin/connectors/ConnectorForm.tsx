import { SynologyConnectorForm } from "../../../common/SynologyConnectorForm"
import type { ConnectorFormProps } from "../../../../plugins/types"
import { synologyDriveSessionSource } from "../auth/auth"

export function ConnectorForm(props: ConnectorFormProps) {
  return (
    <SynologyConnectorForm
      {...props}
      appName="Synology Drive"
      sessionSource={synologyDriveSessionSource}
    />
  )
}
