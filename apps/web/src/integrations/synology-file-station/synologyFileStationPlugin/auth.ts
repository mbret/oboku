import {
  createSynologySessionSignal,
  type SynologySessionSource,
} from "../../synology/useRequestSynologySession"
import { signInSynologyFileStation } from "./client"

export const synologyFileStationSessionSignal = createSynologySessionSignal()

export const synologyFileStationSessionSource: SynologySessionSource = {
  connectorType: "synology-file-station",
  sessionSignal: synologyFileStationSessionSignal,
  signIn: signInSynologyFileStation,
}

export const clearSynologyFileStationSession = () => {
  synologyFileStationSessionSignal.update(undefined)
}
