import type { SynologySessionSource } from "../../../common/useWithSynologySession"
import { signInSynologyDrive } from "../client"

export const synologyDriveSessionSource: SynologySessionSource = {
  connectorType: "synology-drive",
  signIn: signInSynologyDrive,
}
