import { SynologyDownloadBook } from "../../common/SynologyDownloadBook"
import type { DownloadBookComponentProps } from "../../../plugins/types"
import { synologyDriveSessionSource } from "./auth/auth"
import { downloadSynologyDriveBlob } from "./download/client"

export function DownloadBook(
  props: DownloadBookComponentProps<"synology-drive">,
) {
  return (
    <SynologyDownloadBook
      {...props}
      name="Synology Drive"
      sessionSource={synologyDriveSessionSource}
      downloadBlob={function downloadSynologyDriveBook({
        linkData,
        ...params
      }) {
        return downloadSynologyDriveBlob({ ...params, fileId: linkData.fileId })
      }}
    />
  )
}
