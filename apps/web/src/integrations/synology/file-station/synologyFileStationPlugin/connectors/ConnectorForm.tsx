import { SynologyConnectorForm } from "../../../common/SynologyConnectorForm"
import type { ConnectorFormProps } from "../../../../plugins/types"
import { synologyFileStationSessionSource } from "../auth"

export function ConnectorForm(props: ConnectorFormProps) {
  return (
    <SynologyConnectorForm
      {...props}
      appName="File Station"
      sessionSource={synologyFileStationSessionSource}
    />
  )
}
