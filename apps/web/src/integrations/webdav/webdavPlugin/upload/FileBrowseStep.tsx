import { useLingui } from "@lingui/react/macro"
import type { WebdavLinkData } from "@oboku/shared"
import type { TreeNode } from "../../../../common/FileTreeView"
import { notifyError } from "../../../../notifications/toasts"
import type { WebdavBackedType } from "../constants"
import type { WebdavSession } from "../auth/useConnectWebdav"
import { toWebdavNodes } from "../tree"
import type { UploadBookToAddPayload } from "../../../plugins/types"
import { AddBookFileBrowseStep } from "../../../../upload/AddBookFileBrowseStep"

export type WebdavUploadBookToAddPayload<T extends WebdavBackedType> = {
  book: UploadBookToAddPayload["book"]
  link: { type: T; data: WebdavLinkData }
}

export function FileBrowseStep<T extends WebdavBackedType>({
  authResult,
  connectorType,
  headerSubtitle,
  onCancel,
  onClose,
  onGoBack,
}: {
  authResult: WebdavSession
  connectorType: T
  headerSubtitle?: string
  onCancel: () => void
  onClose: (booksToAdd: ReadonlyArray<WebdavUploadBookToAddPayload<T>>) => void
  onGoBack: () => void
}) {
  const { connectorId, listDirectory, url } = authResult
  const { t } = useLingui()

  const handleAddBooks = (selectedFiles: TreeNode[]) => {
    const booksToAdd: WebdavUploadBookToAddPayload<T>[] = selectedFiles.map(
      function toBookToAdd(file) {
        return {
          book: {
            metadata: [{ title: file.label, type: "link" }],
          },
          link: {
            data: {
              connectorId,
              filePath: file.id,
              etag: file.etag,
            },
            type: connectorType,
          },
        }
      },
    )

    onClose(booksToAdd)
  }

  return (
    <AddBookFileBrowseStep
      initialItems={toWebdavNodes(authResult.items)}
      childrenLoader={{
        load: async function loadDirectoryChildren(nodeId) {
          return toWebdavNodes(await listDirectory(nodeId))
        },
        onError: notifyError,
      }}
      headerSubtitle={headerSubtitle ?? t`Connected with connector ${url}`}
      onCancel={onCancel}
      onBack={onGoBack}
      onAddBooks={handleAddBooks}
    />
  )
}
