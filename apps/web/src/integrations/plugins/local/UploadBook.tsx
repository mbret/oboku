import { Trans } from "@lingui/react/macro"
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItem,
  ListItemText,
  Typography,
} from "@mui/material"
import { useDropzone } from "react-dropzone"
import {
  type FileLinkData,
  PLUGIN_FILE_TYPE,
  READER_ACCEPTED_FILE_TYPES,
} from "@oboku/shared"
import type { SourcePlugin, UploadBookToAddPayload } from "../types"
import { type DragEventHandler, useRef } from "react"
import { CancelButton } from "../../../common/forms/CancelButton"

export const UploadBook: SourcePlugin<"file">["UploadBookComponent"] & {
  openFrom?: string
} = ({ onClose, onDragLeave }) => {
  const { acceptedFiles, getRootProps, getInputProps } = useDropzone({
    accept: READER_ACCEPTED_FILE_TYPES,
  })
  const dialogRef = useRef<HTMLDivElement>(null)

  const handleConfirm = () => {
    const payloads: UploadBookToAddPayload<"file">[] = acceptedFiles.map(
      (file) => ({
        book: {
          metadata: [{ type: "link", title: file.name }],
        },
        link: {
          data: { filename: file.name } satisfies FileLinkData,
          type: PLUGIN_FILE_TYPE,
        },
        file,
      }),
    )
    onClose(payloads)
  }

  const handleCancel = () => onClose()

  const _onDragLeave: DragEventHandler<HTMLDivElement> = (e) => {
    onDragLeave?.(e)
  }

  return (
    <Dialog
      onClose={handleCancel}
      slotProps={{
        root: {
          ref: dialogRef,
          onDragLeave: _onDragLeave,
        },
      }}
      open
      fullScreen
    >
      <DialogTitle>
        <Trans>Add a book from device</Trans>
      </DialogTitle>
      <DialogContent style={{ display: "flex" }}>
        <div
          {...getRootProps({ className: "dropzone" })}
          style={{
            justifyContent: "center",
            alignItems: "center",
            flex: 1,
            display: "flex",
          }}
        >
          <input {...getInputProps()} />
          {acceptedFiles.length > 0 ? (
            <List>
              {acceptedFiles.map((file, i) => (
                <ListItem disableGutters key={i}>
                  <ListItemText primary={file.name} />
                </ListItem>
              ))}
            </List>
          ) : (
            <Typography>
              <Trans>
                Drag 'n' drop some files here, or click to select files
              </Trans>
            </Typography>
          )}
        </div>
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={handleCancel} variant="outlined" />
        <Button
          onClick={handleConfirm}
          color="primary"
          disabled={acceptedFiles.length === 0}
        >
          <Trans>Confirm</Trans>
        </Button>
      </DialogActions>
    </Dialog>
  )
}
