import {
  buildKoofrFileContentUrl,
  getKoofrAuthorizationHeaders,
  type KoofrCredentials,
  type KoofrLocation,
} from "@oboku/shared"
import type { Download } from "../../../http/useDownload"

const toFileName = (path: string) => path.split("/").pop() || path

export const downloadKoofrFile = async ({
  credentials,
  location,
  download,
  onDownloadProgress,
  signal,
}: {
  credentials: KoofrCredentials
  location: KoofrLocation
  download: Download
  onDownloadProgress: (progress: number) => void
  signal: AbortSignal
}) => {
  const response = await download({
    url: buildKoofrFileContentUrl(location),
    headers: getKoofrAuthorizationHeaders(credentials),
    onDownloadProgress: function reportDownloadProgress(event) {
      onDownloadProgress(
        event.lengthComputable && event.total > 0
          ? event.loaded / event.total
          : 0,
      )
    },
    responseType: "blob",
    signal,
  })

  return { data: response.data, fileName: toFileName(location.path) }
}
