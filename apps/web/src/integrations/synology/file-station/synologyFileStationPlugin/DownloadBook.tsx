import { SynologyDownloadBook } from "../../common/SynologyDownloadBook"
import type { DownloadBookComponentProps } from "../../../plugins/types"
import { synologyFileStationSessionSource } from "./auth"
import { downloadSynologyFileStationBlob } from "./client"

export function DownloadBook(
  props: DownloadBookComponentProps<"synology-file-station">,
) {
  return (
    <SynologyDownloadBook
      {...props}
      name="Synology File Station"
      sessionSource={synologyFileStationSessionSource}
      downloadBlob={function downloadSynologyFileStationBook({
        linkData,
        ...params
      }) {
        return downloadSynologyFileStationBlob({
          ...params,
          filePath: linkData.filePath,
        })
      }}
    />
  )
}
