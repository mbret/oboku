import { PLUGIN_SYNOLOGY_FILE_STATION_TYPE } from "@oboku/shared"
import { SynologyUploadBook } from "../../common/SynologyUploadBook"
import type { UploadBookComponentProps } from "../../../plugins/types"
import { synologyFileStationSessionSource } from "./auth"
import { browseSynologyFileStation } from "./client"
import {
  loadSynologyFileStationFolder,
  toSynologyFileStationNodes,
} from "./tree"

export function UploadBook(
  props: UploadBookComponentProps<"synology-file-station">,
) {
  return (
    <SynologyUploadBook
      {...props}
      browseRoot={browseSynologyFileStation}
      loadFolder={loadSynologyFileStationFolder}
      sessionSource={synologyFileStationSessionSource}
      toLink={function toSynologyFileStationLink(connectorId, filePath) {
        return {
          type: PLUGIN_SYNOLOGY_FILE_STATION_TYPE,
          data: { connectorId, filePath },
        }
      }}
      toNodes={toSynologyFileStationNodes}
    />
  )
}
