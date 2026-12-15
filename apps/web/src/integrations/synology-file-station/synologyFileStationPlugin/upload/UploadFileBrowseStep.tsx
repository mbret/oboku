import { PLUGIN_SYNOLOGY_FILE_STATION_TYPE } from "@oboku/shared"
import type { SynologyFileStationBrowseItem } from "@oboku/synology"
import { memo } from "react"
import type { TreeNode } from "../../../../common/FileTreeView"
import { useHttpClientApi } from "../../../../http"
import { notifyError } from "../../../../notifications/toasts"
import { AddBookFileBrowseStep } from "../../../../upload/AddBookFileBrowseStep"
import type { SynologyAuthResult } from "../../../synology/SynologyConnectorSelectionStep"
import type { UploadBookToAddPayload } from "../../../plugins/types"
import { clearSynologyFileStationSession } from "../auth"
import { browseSynologyFileStation } from "../client"
import { toSynologyFileStationNodes } from "../tree"

export const UploadFileBrowseStep = memo(function UploadFileBrowseStep({
  authResult,
  onAccountChange,
  onClose,
}: {
  authResult: SynologyAuthResult<SynologyFileStationBrowseItem>
  onAccountChange: () => void
  onClose: (
    booksToAdd?: ReadonlyArray<UploadBookToAddPayload<"synology-file-station">>,
  ) => void
}) {
  const { connectorId, session } = authResult
  const httpClientApi = useHttpClientApi()

  const loadFolder = async (folderPath: string) => {
    try {
      return toSynologyFileStationNodes(
        await browseSynologyFileStation({ folderPath, httpClientApi, session }),
      )
    } catch (error) {
      notifyError(error)

      return []
    }
  }

  const addBooks = (selectedFiles: TreeNode[]) => {
    onClose(
      selectedFiles.map(function toBookToAdd(file) {
        return {
          book: {
            metadata: [{ type: "link", title: file.label }],
          },
          link: {
            data: { connectorId, filePath: file.id },
            type: PLUGIN_SYNOLOGY_FILE_STATION_TYPE,
          },
        }
      }),
    )
  }

  const changeAccount = () => {
    clearSynologyFileStationSession()
    onAccountChange()
  }

  return (
    <AddBookFileBrowseStep
      headerSubtitle={session.auth.baseUrl}
      initialItems={toSynologyFileStationNodes(authResult.items)}
      onAddBooks={addBooks}
      onBack={changeAccount}
      onCancel={() => onClose()}
      onLoadChildren={loadFolder}
    />
  )
})
