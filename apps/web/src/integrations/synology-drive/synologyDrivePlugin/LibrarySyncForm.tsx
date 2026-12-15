import { memo } from "react"
import type { SynologyDriveLibrarySyncDocType } from "@oboku/shared"
import { ConnectorLibrarySyncForm } from "../../plugins/common/ConnectorLibrarySyncForm"
import type { LibrarySyncFormInternalProps } from "../../plugins/types"
import {
  synologyDriveLocationsTree,
  useConnectSynologyDrive,
} from "./locationsTree"

const suppressGlobalErrorToast = { suppressGlobalErrorToast: true }

export const LibrarySyncForm = memo(function LibrarySyncForm(
  props: LibrarySyncFormInternalProps<SynologyDriveLibrarySyncDocType>,
) {
  const connectSynologyDrive = useConnectSynologyDrive({
    meta: suppressGlobalErrorToast,
  })

  return (
    <ConnectorLibrarySyncForm
      {...props}
      connectorType="synology-drive"
      plugin={synologyDriveLocationsTree}
      connect={connectSynologyDrive}
    />
  )
})
