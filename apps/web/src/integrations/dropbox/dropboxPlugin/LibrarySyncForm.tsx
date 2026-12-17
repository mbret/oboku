import { memo } from "react"
import type { DropboxLibrarySyncDocType } from "@oboku/shared"
import { LibrarySyncFormLayout } from "../../plugins/common/LibrarySyncFormLayout"
import { LibrarySyncLocations } from "../../plugins/common/LibrarySyncLocations"
import { useLocationsLibrarySyncForm } from "../../plugins/common/useLocationsLibrarySyncForm"
import type { LibrarySyncFormInternalProps } from "../../plugins/types"
import { dropboxLocationsTree, useConnectDropbox } from "./locationsTree"

export const LibrarySyncForm = memo(function LibrarySyncForm({
  librarySync,
  onSubmit,
  submitLabel,
}: LibrarySyncFormInternalProps<DropboxLibrarySyncDocType>) {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const connection = useConnectDropbox()
  const form = useLocationsLibrarySyncForm({
    librarySync,
    onSubmit,
    connection,
  })

  return (
    <LibrarySyncFormLayout
      control={form.control}
      onSubmit={form.submit}
      submitLabel={submitLabel}
    >
      <LibrarySyncLocations {...form.locations} plugin={dropboxLocationsTree} />
    </LibrarySyncFormLayout>
  )
})
