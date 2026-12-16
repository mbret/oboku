import { Dialog, DialogTitle } from "@mui/material"
import type { SynologyDriveBrowseItem } from "@oboku/synology"
import { memo, useState } from "react"
import {
  type SynologyAuthResult,
  SynologyConnectorSelectionStep,
} from "../../synology/SynologyConnectorSelectionStep"
import type { SourcePlugin } from "../../plugins/types"
import { synologyDriveSessionSource } from "./auth/auth"
import { browseSynologyDrive } from "./client"
import { UploadFileBrowseStep } from "./upload/UploadFileBrowseStep"

export const UploadBook: SourcePlugin<"synology-drive">["UploadBookComponent"] =
  memo(function UploadBook({ onClose, title }) {
    const [authResult, setAuthResult] = useState<
      SynologyAuthResult<SynologyDriveBrowseItem> | undefined
    >(undefined)

    return (
      <Dialog fullScreen onClose={() => onClose()} open>
        <DialogTitle>{title}</DialogTitle>
        {authResult ? (
          <UploadFileBrowseStep
            authResult={authResult}
            onAccountChange={() => setAuthResult(undefined)}
            onClose={onClose}
          />
        ) : (
          <SynologyConnectorSelectionStep
            browseRoot={browseSynologyDrive}
            onAuthenticated={setAuthResult}
            onClose={onClose}
            sessionSource={synologyDriveSessionSource}
          />
        )}
      </Dialog>
    )
  })
