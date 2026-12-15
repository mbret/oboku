import { Dialog, DialogTitle } from "@mui/material"
import type { SynologyFileStationBrowseItem } from "@oboku/synology"
import { memo, useState } from "react"
import {
  type SynologyAuthResult,
  SynologyConnectorSelectionStep,
} from "../../synology/SynologyConnectorSelectionStep"
import type { UploadBookComponentProps } from "../../plugins/types"
import { synologyFileStationSessionSource } from "./auth"
import { browseSynologyFileStation } from "./client"
import { UploadFileBrowseStep } from "./upload/UploadFileBrowseStep"

export const UploadBook = memo(function UploadBook({
  onClose,
  title,
}: UploadBookComponentProps<"synology-file-station">) {
  const [authResult, setAuthResult] = useState<
    SynologyAuthResult<SynologyFileStationBrowseItem> | undefined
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
          browseRoot={browseSynologyFileStation}
          onAuthenticated={setAuthResult}
          onClose={onClose}
          sessionSource={synologyFileStationSessionSource}
        />
      )}
    </Dialog>
  )
})
