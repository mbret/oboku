import { Dialog, DialogTitle } from "@mui/material"
import {
  type KoofrCredentials,
  type KoofrPlace,
  listKoofrFiles,
  listKoofrPlaces,
} from "@oboku/shared"
import { memo, useState } from "react"
import type { TreeNode } from "../../../common/FileTreeView"
import { useExtractConnectorData } from "../../../connectors/useExtractConnectorData"
import { notifyError } from "../../../notifications/toasts"
import { AddBookFileBrowseStep } from "../../../upload/AddBookFileBrowseStep"
import { UploadConnectorSelectionStep } from "../../../upload/UploadConnectorSelectionStep"
import type {
  UploadBookComponentProps,
  UploadBookToAddPayload,
} from "../../plugins/types"
import { toFileNodes, toKoofrLocation, toPlaceNodes } from "./browse"
import { toKoofrUserError } from "./errors"

type KoofrAuthResult = {
  connectorId: string
  credentials: KoofrCredentials
  places: KoofrPlace[]
}

function FileBrowseStep({
  authResult: { connectorId, credentials, places },
  onCancel,
  onBack,
  onClose,
}: {
  authResult: KoofrAuthResult
  onCancel: () => void
  onBack: () => void
  onClose: (booksToAdd: ReadonlyArray<UploadBookToAddPayload<"koofr">>) => void
}) {
  const loadFolderChildren = async (nodeId: string) => {
    const folder = toKoofrLocation(nodeId)

    try {
      return toFileNodes(folder, await listKoofrFiles(credentials, folder))
    } catch (error) {
      notifyError(toKoofrUserError(error))
      return []
    }
  }

  const addSelectedBooks = (selectedFiles: TreeNode[]) => {
    onClose(
      selectedFiles.map(function toBookToAdd(file) {
        const { mountId, path } = toKoofrLocation(file.id)

        return {
          book: { metadata: [{ title: file.label, type: "link" }] },
          link: {
            type: "koofr",
            data: { connectorId, mountId, filePath: path },
          },
        }
      }),
    )
  }

  return (
    <AddBookFileBrowseStep
      initialItems={toPlaceNodes(places)}
      onLoadChildren={loadFolderChildren}
      headerSubtitle={`Connected as ${credentials.username}`}
      onCancel={onCancel}
      onBack={onBack}
      onAddBooks={addSelectedBooks}
    />
  )
}

export const UploadBook = memo(function UploadBook({
  onClose,
  title,
}: UploadBookComponentProps<"koofr">) {
  const [authResult, setAuthResult] = useState<KoofrAuthResult | undefined>(
    undefined,
  )
  const { mutateAsync: extractConnectorData } = useExtractConnectorData({
    type: "koofr",
  })

  const authenticate = async (
    connectorId: string,
  ): Promise<KoofrAuthResult> => {
    const { data } = await extractConnectorData({ connectorId })
    const credentials = { username: data.username, password: data.password }

    const places = await listKoofrPlaces(credentials).catch(
      function throwUserError(error: unknown) {
        throw toKoofrUserError(error)
      },
    )

    return { connectorId, credentials, places }
  }

  const closeWithoutBooks = () => {
    onClose()
  }

  const goBackToConnectorSelection = () => {
    setAuthResult(undefined)
  }

  return (
    <Dialog fullScreen onClose={closeWithoutBooks} open>
      <DialogTitle>{title}</DialogTitle>
      {authResult ? (
        <FileBrowseStep
          authResult={authResult}
          onCancel={closeWithoutBooks}
          onBack={goBackToConnectorSelection}
          onClose={onClose}
        />
      ) : (
        <UploadConnectorSelectionStep<KoofrAuthResult>
          connectorType="koofr"
          authenticate={authenticate}
          onAuthenticated={setAuthResult}
          onClose={closeWithoutBooks}
        />
      )}
    </Dialog>
  )
})
