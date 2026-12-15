import {
  type ConnectorLibrarySyncData,
  isEverythingOrPicked,
  type SettingsConnectorType,
  type StoredDirectives,
} from "@oboku/shared"
import { useController, useForm } from "react-hook-form"
import { errorToHelperText } from "../../../common/forms/errorToHelperText"
import { ConnectorSelector } from "../../../connectors/ConnectorSelector"
import type {
  LibrarySyncFormData,
  LibrarySyncFormInternalProps,
} from "../types"
import { LibrarySyncFormLayout } from "./LibrarySyncFormLayout"
import { LibrarySyncLocations } from "./LibrarySyncLocations"
import {
  buildLibrarySyncSubmitPayload,
  type FormDefaultsSource,
  getLibrarySyncFormBaseDefaults,
} from "./librarySyncFormHelpers"
import type { LocationsTreePlugin } from "./locationsTreePlugin"

type ConnectorLibrarySync<Location> = FormDefaultsSource & {
  readonly directives?: ReadonlyArray<StoredDirectives>
  readonly data_v2?: Readonly<ConnectorLibrarySyncData<Location>>
}

type ConnectorLibrarySyncFormData<Location> = LibrarySyncFormData<{
  connectorId: string
  everything: boolean
  locations: Location[]
  directives: StoredDirectives[]
}>

function validateEverythingOrPicked(
  locations: ReadonlyArray<unknown>,
  { everything }: { everything: boolean },
) {
  return (
    isEverythingOrPicked({ everything, items: locations }) ||
    "Pick at least one folder or file, or check Everything."
  )
}

/**
 * The library sync form of a source that signs in with a connector, and that
 * covers Everything or the folders and files that the user picks. `connect`
 * comes from the connect hook of the source, as `LibrarySyncLocations` asks.
 */
export function ConnectorLibrarySyncForm<Session, Location, Item>({
  librarySync,
  onSubmit,
  submitLabel,
  connectorType,
  plugin,
  connect,
}: Omit<LibrarySyncFormInternalProps, "librarySync"> & {
  librarySync?: ConnectorLibrarySync<Location>
  connectorType: SettingsConnectorType
  plugin: LocationsTreePlugin<Session, Location, Item>
  connect: (connectorId: string) => Promise<Session>
}) {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const { control, handleSubmit } = useForm<
    ConnectorLibrarySyncFormData<Location>
  >({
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
      rules: { validate: validateEverythingOrPicked },
    })

  return (
    <LibrarySyncFormLayout
      control={control}
      onSubmit={handleSubmit(function submitLibrarySync(data) {
        const data_v2: ConnectorLibrarySyncData<Location> = {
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
        connectorType={connectorType}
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
        plugin={plugin}
        connect={connect}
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
}
