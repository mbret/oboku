import {
  createSynologySessionSignal,
  type SynologySessionSource,
} from "../../../synology/useRequestSynologySession"
import { signInSynologyDrive } from "../client"

export const synologyDriveSessionSignal = createSynologySessionSignal()

export const synologyDriveSessionSource: SynologySessionSource = {
  connectorType: "synology-drive",
  sessionSignal: synologyDriveSessionSignal,
  signIn: signInSynologyDrive,
}

export const clearSynologyDriveSession = () => {
  synologyDriveSessionSignal.update(undefined)
}
