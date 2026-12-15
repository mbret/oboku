import type { UseMutation$Options } from "reactjrx"
import {
  createSynologySessionSignal,
  type SynologySessionSource,
  useRequestSynologySession,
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

export const useRequestSynologyDriveSession = (
  options?: Pick<UseMutation$Options<unknown>, "meta">,
) => useRequestSynologySession(synologyDriveSessionSource, options)
