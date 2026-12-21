import { memo } from "react"
import type {
  GoogleDriveLibrarySyncDocType,
  StoredDirectives,
} from "@oboku/shared"
import { useController, useForm, useWatch } from "react-hook-form"
import { LibrarySyncFormLayout } from "../../plugins/common/LibrarySyncFormLayout"
import {
  buildLibrarySyncSubmitPayload,
  getLibrarySyncFormBaseDefaults,
} from "../../plugins/common/librarySyncFormHelpers"
import { LibrarySyncLocations } from "../../plugins/common/LibrarySyncLocations"
import type {
  LibrarySyncFormData,
  LibrarySyncFormInternalProps,
} from "../../plugins/types"
import {
  googleDriveLocationsTree,
  useConnectGoogleDrive,
} from "./locationsTree"

const suppressGlobalErrorToast = { suppressGlobalErrorToast: true }

type GoogleDriveLibrarySyncData = NonNullable<
  GoogleDriveLibrarySyncDocType["data_v2"]
>

type GoogleDriveFormData = LibrarySyncFormData<{
  locations: string[]
  directives: StoredDirectives[]
}>

export const LibrarySyncForm = memo(function LibrarySyncForm({
  librarySync,
  onSubmit,
  submitLabel,
}: LibrarySyncFormInternalProps<GoogleDriveLibrarySyncDocType>) {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const connection = useConnectGoogleDrive({
    meta: suppressGlobalErrorToast,
  })
  const { control, handleSubmit } = useForm<GoogleDriveFormData>({
    mode: "onChange",
    defaultValues: {
      ...getLibrarySyncFormBaseDefaults(librarySync),
      locations: [...(librarySync?.data_v2?.items ?? [])],
      directives: [...(librarySync?.directives ?? [])],
    },
  })
  const { field: locationsField } = useController({
    control,
    name: "locations",
  })
  const { field: directivesField } = useController({
    control,
    name: "directives",
  })
  const shelfFolders = useWatch({ control, name: "shelfFolders" })

  return (
    <LibrarySyncFormLayout
      control={control}
      onSubmit={handleSubmit(function submitGoogleDriveLibrarySync(data) {
        const data_v2: GoogleDriveLibrarySyncData = { items: data.locations }

        onSubmit({
          ...buildLibrarySyncSubmitPayload(data, data_v2),
          directives: data.directives,
        })
      })}
      submitLabel={submitLabel}
    >
      <LibrarySyncLocations
        plugin={googleDriveLocationsTree}
        connection={connection}
        locations={locationsField.value}
        onLocationsChange={locationsField.onChange}
        directives={{
          stored: directivesField.value,
          onChange: directivesField.onChange,
        }}
        shelfFolders={shelfFolders}
      />
    </LibrarySyncFormLayout>
  )
})
