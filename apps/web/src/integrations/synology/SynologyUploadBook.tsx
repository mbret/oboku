import { Dialog, DialogTitle } from "@mui/material"
import type { SourceType } from "@oboku/shared"
import { useState } from "react"
import type { TreeNode } from "../../common/FileTreeView"
import { useHttpClientApi } from "../../http"
import { notifyError } from "../../notifications/toasts"
import { AddBookFileBrowseStep } from "../../upload/AddBookFileBrowseStep"
import type {
  UploadBookComponentProps,
  UploadBookToAddPayload,
} from "../plugins/types"
import {
  type SynologyAuthResult,
  SynologyConnectorSelectionStep,
} from "./SynologyConnectorSelectionStep"
import type {
  SynologyFolderLoader,
  SynologyRootBrowser,
} from "./useConnectSynology"
import type { SynologySessionSource } from "./useRequestSynologySession"

type SynologyBrowseProps<T extends SourceType, TItem> = {
  loadFolder: SynologyFolderLoader
  /** The book file of a picked node. */
  toLink: (
    connectorId: string,
    nodeId: string,
  ) => UploadBookToAddPayload<T>["link"]
  toNodes: (items: ReadonlyArray<TItem>) => TreeNode[]
}

function SynologyUploadBrowseStep<T extends SourceType, TItem>({
  authResult: { connectorId, items, session },
  loadFolder,
  onAccountChange,
  onClose,
  toLink,
  toNodes,
}: SynologyBrowseProps<T, TItem> &
  Pick<UploadBookComponentProps<T>, "onClose"> & {
    authResult: SynologyAuthResult<TItem>
    onAccountChange: () => void
  }) {
  const httpClientApi = useHttpClientApi()

  const loadFolderOrNotify = async (nodeId: string) => {
    try {
      return await loadFolder({ httpClientApi, session }, nodeId)
    } catch (error) {
      notifyError(error)

      return []
    }
  }

  const addBooks = (selectedFiles: TreeNode[]) => {
    onClose(
      selectedFiles.map(function toBookToAdd(file) {
        return {
          book: { metadata: [{ type: "link", title: file.label }] },
          link: toLink(connectorId, file.id),
        }
      }),
    )
  }

  return (
    <AddBookFileBrowseStep
      headerSubtitle={session.auth.baseUrl}
      initialItems={toNodes(items)}
      onAddBooks={addBooks}
      onBack={onAccountChange}
      onCancel={() => onClose()}
      onLoadChildren={loadFolderOrNotify}
    />
  )
}

/** Adds books from the files that the user picks on the NAS. */
export function SynologyUploadBook<T extends SourceType, TItem>({
  browseRoot,
  onClose,
  sessionSource,
  title,
  ...browseProps
}: SynologyBrowseProps<T, TItem> &
  Pick<UploadBookComponentProps<T>, "onClose" | "title"> & {
    browseRoot: SynologyRootBrowser<TItem>
    sessionSource: SynologySessionSource
  }) {
  const [authResult, setAuthResult] = useState<
    SynologyAuthResult<TItem> | undefined
  >(undefined)

  const changeAccount = () => {
    sessionSource.sessionSignal.update(undefined)
    setAuthResult(undefined)
  }

  return (
    <Dialog fullScreen onClose={() => onClose()} open>
      <DialogTitle>{title}</DialogTitle>
      {authResult ? (
        <SynologyUploadBrowseStep
          {...browseProps}
          authResult={authResult}
          onAccountChange={changeAccount}
          onClose={onClose}
        />
      ) : (
        <SynologyConnectorSelectionStep
          browseRoot={browseRoot}
          onAuthenticated={setAuthResult}
          onClose={onClose}
          sessionSource={sessionSource}
        />
      )}
    </Dialog>
  )
}
