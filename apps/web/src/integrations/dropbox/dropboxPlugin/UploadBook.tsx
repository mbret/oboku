import {
  CircularProgress,
  DialogActions,
  DialogContent,
  Stack,
  styled,
} from "@mui/material"
import { useMutation } from "@tanstack/react-query"
import { memo } from "react"
import type { FolderLoader, TreeNode } from "../../../common/FileTreeView"
import { CancelButton } from "../../../common/forms/CancelButton"
import { useMountOnce } from "../../../common/useMountOnce"
import { notifyError } from "../../../notifications/toasts"
import { AddBookFileBrowseStep } from "../../../upload/AddBookFileBrowseStep"
import { AddBookFromSourceDialog } from "../../../upload/AddBookFromSourceDialog"
import type {
  UploadBookComponentProps,
  UploadBookToAddPayload,
} from "../../plugins/types"
import { toDropboxUserError } from "./lib/errors"
import {
  type DropboxSession,
  loadDropboxFolder,
  toDropboxRootNodes,
  useConnectDropbox,
} from "./locationsTree"

const ConnectingStack = styled(Stack)(({ theme }) => ({
  alignItems: "center",
  padding: theme.spacing(4),
}))

const toBookToAdd = (file: TreeNode): UploadBookToAddPayload<"dropbox"> => ({
  book: { metadata: [{ type: "link", title: file.label }] },
  link: { type: "dropbox", data: { fileId: file.id } },
})

/** Lists a folder of the user's Dropbox. A failure shows a toast. */
const createDropboxFolderLoader = (session: DropboxSession): FolderLoader =>
  async function loadFolderOrNotify(nodeId) {
    try {
      return await loadDropboxFolder(session, nodeId)
    } catch (error) {
      notifyError(toDropboxUserError(error))
      throw error
    }
  }

export const UploadBook = memo(function UploadBook({
  onClose,
  title,
}: UploadBookComponentProps<"dropbox">) {
  const { connect } = useConnectDropbox()

  const closeWithoutBooks = () => {
    onClose()
  }

  const { mutate: connectToDropbox, data: session } = useMutation({
    mutationFn: async function connectOrThrowUserError() {
      try {
        return await connect()
      } catch (error) {
        throw toDropboxUserError(error)
      }
    },
    onError: closeWithoutBooks,
  })

  useMountOnce(function connectOnOpen() {
    connectToDropbox()
  })

  return (
    <AddBookFromSourceDialog onClose={closeWithoutBooks} title={title}>
      {session ? (
        <AddBookFileBrowseStep
          initialItems={toDropboxRootNodes(session)}
          onLoadChildren={createDropboxFolderLoader(session)}
          onCancel={closeWithoutBooks}
          onAddBooks={function addSelectedBooks(files) {
            onClose(files.map(toBookToAdd))
          }}
        />
      ) : (
        <>
          <DialogContent>
            <ConnectingStack>
              <CircularProgress aria-label="Connecting to Dropbox" />
            </ConnectingStack>
          </DialogContent>
          <DialogActions>
            <CancelButton onClick={closeWithoutBooks} />
          </DialogActions>
        </>
      )}
    </AddBookFromSourceDialog>
  )
})
