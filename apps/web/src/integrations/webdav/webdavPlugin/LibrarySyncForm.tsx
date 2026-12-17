import { memo } from "react"
import type { WebDAVLibrarySyncDocType } from "@oboku/shared"
import { ConnectorSelector } from "../../../connectors/ConnectorSelector"
import { LibrarySyncFormLayout } from "../../plugins/common/LibrarySyncFormLayout"
import { LibrarySyncLocations } from "../../plugins/common/LibrarySyncLocations"
import { useConnectorLibrarySyncForm } from "../../plugins/common/useConnectorLibrarySyncForm"
import type { LibrarySyncFormInternalProps } from "../../plugins/types"
import { useConnectWebdav } from "./auth/useConnectWebdav"
import { webdavLocationsTree } from "./locationsTree"
import { WebdavRequirementsAlert } from "./WebdavRequirementsAlert"

const suppressGlobalErrorToast = { suppressGlobalErrorToast: true }

export const LibrarySyncForm = memo(function LibrarySyncForm({
  librarySync,
  onSubmit,
  submitLabel,
}: LibrarySyncFormInternalProps<WebDAVLibrarySyncDocType>) {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const connectWebdav = useConnectWebdav(
    { connectorType: "webdav" },
    { meta: suppressGlobalErrorToast },
  )
  const form = useConnectorLibrarySyncForm({
    librarySync,
    onSubmit,
    connect: connectWebdav,
  })

  return (
    <LibrarySyncFormLayout
      control={form.control}
      onSubmit={form.submit}
      submitLabel={submitLabel}
    >
      <WebdavRequirementsAlert />
      <ConnectorSelector {...form.connectorSelector} connectorType="webdav" />
      <LibrarySyncLocations
        key={form.connectorId}
        {...form.locations}
        plugin={webdavLocationsTree}
      />
    </LibrarySyncFormLayout>
  )
})
