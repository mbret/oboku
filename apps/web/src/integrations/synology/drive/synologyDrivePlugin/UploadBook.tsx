import { PLUGIN_SYNOLOGY_DRIVE_TYPE } from "@oboku/shared"
import { SynologyUploadBook } from "../../common/SynologyUploadBook"
import type { UploadBookComponentProps } from "../../../plugins/types"
import { synologyDriveSessionSource } from "./auth/auth"
import {
  loadSynologyDriveFolder,
  toSynologyDriveNodes,
} from "./browsing/locations"
import { browseSynologyDrive } from "./client"

export function UploadBook(props: UploadBookComponentProps<"synology-drive">) {
  return (
    <SynologyUploadBook
      {...props}
      browseRoot={browseSynologyDrive}
      loadFolder={loadSynologyDriveFolder}
      sessionSource={synologyDriveSessionSource}
      toLink={function toSynologyDriveLink(connectorId, fileId) {
        return {
          type: PLUGIN_SYNOLOGY_DRIVE_TYPE,
          data: { connectorId, fileId },
        }
      }}
      toNodes={toSynologyDriveNodes}
    />
  )
}
