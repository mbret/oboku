import type { I18n } from "@lingui/core"
import { useLingui } from "@lingui/react/macro"
import type { SourceType } from "@oboku/shared"
import { useState } from "react"
import type { TreeNode } from "../../../common/FileTreeView"
import { useHttpClientApi } from "../../../http"
import { notifyError } from "../../../notifications/toasts"
import { AddBookFileBrowseStep } from "../../../upload/AddBookFileBrowseStep"
import { AddBookFromSourceDialog } from "../../../upload/AddBookFromSourceDialog"
import type {
  UploadBookComponentProps,
  UploadBookToAddPayload,
} from "../../plugins/types"
import {
  type SynologyAuthResult,
  SynologyConnectorSelectionStep,
} from "./SynologyConnectorSelectionStep"
import type {
  SynologyFolderLoader,
  SynologyRootBrowser,
} from "./useConnectSynology"
import type { SynologySessionSource } from "./useWithSynologySession"

type SynologyBrowseProps<T extends SourceType, TItem> = {
  loadFolder: SynologyFolderLoader
  /** The book file of a picked node. */
  toLink: (
    connectorId: string,
    nodeId: string,
  ) => UploadBookToAddPayload<T>["link"]
  toNodes: (items: ReadonlyArray<TItem>, options: { i18n: I18n }) => TreeNode[]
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
  const { i18n } = useLingui()
  const httpClientApi = useHttpClientApi()

  function addBooks(selectedFiles: TreeNode[]) {
    onClose(
      selectedFiles.map(function toBookToAdd(file) {
        return {
          book: { metadata: [{ type: "link", title: file.label }] },
          link: toLink(connectorId, file.id),
        }
      }),
    )
  }

  function closeWithoutBooks() {
    onClose()
  }

  return (
    <AddBookFileBrowseStep
      headerSubtitle={session.auth.baseUrl}
      initialItems={toNodes(items, { i18n })}
      onAddBooks={addBooks}
      onBack={onAccountChange}
      onCancel={closeWithoutBooks}
      childrenLoader={{
        load: function loadNasFolder(nodeId) {
          return loadFolder({ httpClientApi, session }, nodeId)
        },
        onError: notifyError,
      }}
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

  function changeAccount() {
    setAuthResult(undefined)
  }

  function closeWithoutBooks() {
    onClose()
  }

  return (
    <AddBookFromSourceDialog onClose={closeWithoutBooks} title={title}>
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
    </AddBookFromSourceDialog>
  )
}
