import { memo } from "react"
import type { SynologyFileStationLibrarySyncDocType } from "@oboku/shared"
import { ConnectorSelector } from "../../../connectors/ConnectorSelector"
import { LibrarySyncFormLayout } from "../../plugins/common/LibrarySyncFormLayout"
import { toConnectorConnection } from "../../plugins/common/connectorConnection"
import { LibrarySyncLocations } from "../../plugins/common/LibrarySyncLocations"
import { useConnectorLibrarySyncForm } from "../../plugins/common/useConnectorLibrarySyncForm"
import type { LibrarySyncFormInternalProps } from "../../plugins/types"
import {
  synologyFileStationLocationsTree,
  useConnectSynologyFileStation,
} from "./locationsTree"

const suppressGlobalErrorToast = { suppressGlobalErrorToast: true }

export const LibrarySyncForm = memo(function LibrarySyncForm({
  librarySync,
  onSubmit,
  submitLabel,
}: LibrarySyncFormInternalProps<SynologyFileStationLibrarySyncDocType>) {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const connectSynologyFileStation = useConnectSynologyFileStation({
    meta: suppressGlobalErrorToast,
  })
  const form = useConnectorLibrarySyncForm({ librarySync, onSubmit })

  return (
    <LibrarySyncFormLayout
      control={form.control}
      onSubmit={form.submit}
      submitLabel={submitLabel}
    >
      <ConnectorSelector
        {...form.connectorSelector}
        connectorType="synology-file-station"
      />
      <LibrarySyncLocations
        key={form.connectorId}
        {...form.locations}
        plugin={synologyFileStationLocationsTree}
        connection={toConnectorConnection(
          form.connectorId,
          connectSynologyFileStation,
        )}
      />
    </LibrarySyncFormLayout>
  )
})
