import { useLingui } from "@lingui/react/macro"
import { CircularProgress, DialogContent } from "@mui/material"
import { useMutation } from "@tanstack/react-query"
import { memo } from "react"
import { useMountOnce } from "../../../common/useMountOnce"
import { notifyError } from "../../../notifications/toasts"
import { AddBookFileBrowseStep } from "../../../upload/AddBookFileBrowseStep"
import { AddBookFromSourceDialog } from "../../../upload/AddBookFromSourceDialog"
import type { UploadBookComponentProps } from "../../plugins/types"
import { toDropboxUserError } from "./lib/errors"
import {
  loadDropboxFolder,
  toDropboxRootNodes,
  useConnectDropbox,
} from "./locationsTree"

export const UploadBook = memo(function UploadBook({
  onClose,
  title,
}: UploadBookComponentProps<"dropbox">) {
  const { t } = useLingui()
  const { connect } = useConnectDropbox()
  const closeWithoutBooks = () => onClose()
  const { mutate: connectToDropbox, data: session } = useMutation({
    mutationFn: function connectOrThrowUserError() {
      return connect().catch(function throwUserError(error) {
        throw toDropboxUserError(error)
      })
    },
    onError: closeWithoutBooks,
  })

  useMountOnce(connectToDropbox)

  return (
    <AddBookFromSourceDialog onClose={closeWithoutBooks} title={title}>
      {session ? (
        <AddBookFileBrowseStep
          initialItems={toDropboxRootNodes(session)}
          childrenLoader={{
            load: function loadDropboxFolderChildren(nodeId) {
              return loadDropboxFolder(session, nodeId)
            },
            onError: function notifyDropboxError(error) {
              notifyError(toDropboxUserError(error))
            },
          }}
          onCancel={closeWithoutBooks}
          onAddBooks={function addSelectedBooks(files) {
            onClose(
              files.map((file) => ({
                book: { metadata: [{ type: "link", title: file.label }] },
                link: { type: "dropbox", data: { fileId: file.id } },
              })),
            )
          }}
        />
      ) : (
        <DialogContent>
          <CircularProgress aria-label={t`Connecting to Dropbox`} />
        </DialogContent>
      )}
    </AddBookFromSourceDialog>
  )
})
