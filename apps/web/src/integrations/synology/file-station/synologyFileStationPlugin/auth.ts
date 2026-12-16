import type { SynologySessionSource } from "../../common/useWithSynologySession"
import { signInSynologyFileStation } from "./client"

export const synologyFileStationSessionSource: SynologySessionSource = {
  connectorType: "synology-file-station",
  signIn: signInSynologyFileStation,
}
