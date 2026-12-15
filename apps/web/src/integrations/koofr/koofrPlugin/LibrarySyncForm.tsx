import { memo } from "react"
import type {
  KoofrLibrarySyncDocType,
  KoofrLibrarySyncLocation,
  StoredDirectives,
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
import { useConnectKoofr } from "./connect"
import { koofrLocationsTree } from "./locationsTree"

const suppressGlobalErrorToast = { suppressGlobalErrorToast: true }

type KoofrLibrarySyncData = NonNullable<KoofrLibrarySyncDocType["data_v2"]>

type KoofrFormData = LibrarySyncFormData<{
  connectorId: string
  everything: boolean
  locations: KoofrLibrarySyncLocation[]
  directives: StoredDirectives[]
}>

export const LibrarySyncForm = memo(function LibrarySyncForm({
  librarySync,
  onSubmit,
  submitLabel,
}: LibrarySyncFormInternalProps<KoofrLibrarySyncDocType>) {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const connectKoofr = useConnectKoofr({ meta: suppressGlobalErrorToast })
  const { control, handleSubmit } = useForm<KoofrFormData>({
    mode: "onChange",
    defaultValues: {
      ...getLibrarySyncFormBaseDefaults(librarySync),
      connectorId: librarySync?.data_v2?.connectorId ?? "",
      everything: librarySync?.data_v2?.everything ?? false,
      locations: [...(librarySync?.data_v2?.items ?? [])],
      directives: [...(librarySync?.directives ?? [])],
    },
  })
  const { field: connectorField, fieldState: connectorFieldState } =
    useController({ control, name: "connectorId", rules: { required: true } })
  const { field: directivesField } = useController({
    control,
    name: "directives",
  })
  const { field: everythingField } = useController({
    control,
    name: "everything",
    rules: { deps: ["locations"] },
  })
  const { field: locationsField, fieldState: locationsFieldState } =
    useController({
      control,
      name: "locations",
      rules: {
        validate: function isEverythingOrPicked(locations, { everything }) {
          return (
            everything ||
            locations.length > 0 ||
            "Pick at least one folder or file, or check Everything."
          )
        },
      },
    })

  return (
    <LibrarySyncFormLayout
      control={control}
      onSubmit={handleSubmit(function submitKoofrLibrarySync(data) {
        const data_v2: KoofrLibrarySyncData = {
          connectorId: data.connectorId,
          everything: data.everything,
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
        connectorType="koofr"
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
        plugin={koofrLocationsTree}
        connect={connectKoofr}
        connectorId={connectorField.value}
        everything={{
          isChecked: everythingField.value,
          onChange: everythingField.onChange,
        }}
        locations={locationsField.value}
        onLocationsChange={locationsField.onChange}
        directives={{
          stored: directivesField.value,
          onChange: directivesField.onChange,
        }}
        error={locationsFieldState.error?.message}
      />
    </LibrarySyncFormLayout>
  )
})
