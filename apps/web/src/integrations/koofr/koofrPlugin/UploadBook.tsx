import { memo, useState } from "react"
import type { TreeNode } from "../../../common/FileTreeView"
import { AddBookFileBrowseStep } from "../../../upload/AddBookFileBrowseStep"
import { AddBookFromConnectorDialog } from "../../../upload/AddBookFromConnectorDialog"
import { UploadConnectorSelectionStep } from "../../../upload/UploadConnectorSelectionStep"
import type {
  UploadBookComponentProps,
  UploadBookToAddPayload,
} from "../../plugins/types"
import { toKoofrLocation, toPlaceNodes } from "./browse"
import {
  createKoofrFolderLoader,
  type KoofrSession,
  useConnectKoofr,
} from "./connect"

function FileBrowseStep({
  authResult: { connectorId, credentials, places },
  onCancel,
  onBack,
  onClose,
}: {
  authResult: KoofrSession
  onCancel: () => void
  onBack: () => void
  onClose: (booksToAdd: ReadonlyArray<UploadBookToAddPayload<"koofr">>) => void
}) {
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
      onLoadChildren={createKoofrFolderLoader(credentials)}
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
  const [authResult, setAuthResult] = useState<KoofrSession | undefined>(
    undefined,
  )
  const connectKoofr = useConnectKoofr()

  const closeWithoutBooks = () => {
    onClose()
  }

  const goBackToConnectorSelection = () => {
    setAuthResult(undefined)
  }

  return (
    <AddBookFromConnectorDialog onClose={closeWithoutBooks} title={title}>
      {authResult ? (
        <FileBrowseStep
          authResult={authResult}
          onCancel={closeWithoutBooks}
          onBack={goBackToConnectorSelection}
          onClose={onClose}
        />
      ) : (
        <UploadConnectorSelectionStep<KoofrSession>
          connectorType="koofr"
          authenticate={connectKoofr}
          onAuthenticated={setAuthResult}
          onClose={closeWithoutBooks}
        />
      )}
    </AddBookFromConnectorDialog>
  )
})
