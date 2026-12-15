import { memo } from "react"
import { SynologyDownloadBook } from "../../synology/SynologyDownloadBook"
import type { DownloadBookComponentProps } from "../../plugins/types"
import { synologyFileStationSessionSource } from "./auth"
import { downloadSynologyFileStationBlob } from "./client"

export const DownloadBook = memo(function DownloadBook(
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
})
