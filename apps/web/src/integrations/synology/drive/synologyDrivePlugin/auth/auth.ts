import type { SynologySessionSource } from "../../../common/useSynologySession"
import { signInSynologyDrive } from "../client"

export const synologyDriveSessionSource: SynologySessionSource = {
  connectorType: "synology-drive",
  signIn: signInSynologyDrive,
}
