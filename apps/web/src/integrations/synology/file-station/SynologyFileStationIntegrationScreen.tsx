import { SynologyIntegrationScreen } from "../common/SynologyIntegrationScreen"
import { synologyFileStationSessionSignal } from "./synologyFileStationPlugin/auth"

export function SynologyFileStationIntegrationScreen() {
  return (
    <SynologyIntegrationScreen
      connectorType="synology-file-station"
      sessionSignal={synologyFileStationSessionSignal}
      title="Synology File Station"
    />
  )
}
