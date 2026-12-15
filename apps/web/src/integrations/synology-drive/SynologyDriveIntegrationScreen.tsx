import { SynologyIntegrationScreen } from "../synology/SynologyIntegrationScreen"
import { synologyDriveSessionSignal } from "./synologyDrivePlugin/auth/auth"

export function SynologyDriveIntegrationScreen() {
  return (
    <SynologyIntegrationScreen
      connectorType="synology-drive"
      sessionSignal={synologyDriveSessionSignal}
      title="Synology Drive"
    />
  )
}
