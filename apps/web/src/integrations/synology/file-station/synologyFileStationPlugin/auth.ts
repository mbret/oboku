import type { SynologySessionSource } from "../../common/useSynologySession"
import { signInSynologyFileStation } from "./client"

export const synologyFileStationSessionSource: SynologySessionSource = {
  connectorType: "synology-file-station",
  signIn: signInSynologyFileStation,
}
