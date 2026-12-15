import { memo } from "react"
import type {
  StoredDirectives,
  SynologyDriveLibrarySyncDocType,
} from "@oboku/shared"
import { useController, useForm } from "react-hook-form"
import { errorToHelperText } from "../../../common/forms/errorToHelperText"
import { ConnectorSelector } from "../../../connectors/ConnectorSelector"
import { LibrarySyncFormLayout } from "../../plugins/common/LibrarySyncFormLayout"
import {
  buildLibrarySyncSubmitPayload,
  getLibrarySyncFormBaseDefaults,
} from "../../plugins/common/librarySyncFormHelpers"
import type {
  LibrarySyncFormData,
  LibrarySyncFormInternalProps,
} from "../../plugins/types"
import { LibrarySyncLocations } from "../../plugins/common/LibrarySyncLocations"
import {
  synologyDriveLocationsTree,
  useConnectSynologyDrive,
} from "./locationsTree"

const suppressGlobalErrorToast = { suppressGlobalErrorToast: true }

type SynologyDriveLibrarySyncData = NonNullable<
  SynologyDriveLibrarySyncDocType["data_v2"]
>

type SynologyDriveFormData = LibrarySyncFormData<{
  connectorId: string
  locations: string[]
  directives: StoredDirectives[]
}>

export const LibrarySyncForm = memo(function LibrarySyncForm({
  librarySync,
  onSubmit,
  submitLabel,
}: LibrarySyncFormInternalProps<SynologyDriveLibrarySyncDocType>) {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const connectSynologyDrive = useConnectSynologyDrive({
    meta: suppressGlobalErrorToast,
  })
  const { control, handleSubmit } = useForm<SynologyDriveFormData>({
    mode: "onChange",
    defaultValues: {
      ...getLibrarySyncFormBaseDefaults(librarySync),
      connectorId: librarySync?.data_v2?.connectorId ?? "",
      locations: [...(librarySync?.data_v2?.items ?? [])],
      directives: [...(librarySync?.directives ?? [])],
    },
  })
  const { field: connectorField, fieldState: connectorFieldState } =
    useController({ control, name: "connectorId", rules: { required: true } })
  const { field: locationsField } = useController({
    control,
    name: "locations",
  })
  const { field: directivesField } = useController({
    control,
    name: "directives",
  })

  return (
    <LibrarySyncFormLayout
      control={control}
      onSubmit={handleSubmit(function submitSynologyDriveLibrarySync(data) {
        const data_v2: SynologyDriveLibrarySyncData = {
          connectorId: data.connectorId,
          items: data.locations,
        }

        onSubmit({
          ...buildLibrarySyncSubmitPayload(data, data_v2),
          directives: data.directives,
        })
      })}
      submitLabel={submitLabel}
    >
      <ConnectorSelector
        {...connectorField}
        connectorType="synology-drive"
        onChange={function selectConnector(event) {
          locationsField.onChange([])
          directivesField.onChange([])
          connectorField.onChange(event)
        }}
        helperText={
          connectorFieldState.invalid
            ? errorToHelperText(connectorFieldState.error)
            : undefined
        }
        error={connectorFieldState.invalid}
      />
      <LibrarySyncLocations
        key={connectorField.value}
        plugin={synologyDriveLocationsTree}
        connect={connectSynologyDrive}
        connectorId={connectorField.value}
        locations={locationsField.value}
        onLocationsChange={locationsField.onChange}
        directives={{
          stored: directivesField.value,
          onChange: directivesField.onChange,
        }}
      />
    </LibrarySyncFormLayout>
  )
})
