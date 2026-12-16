import {
  type ConnectorLibrarySyncData,
  isEverythingOrPicked,
  type StoredDirectives,
} from "@oboku/shared"
import { useController, useForm } from "react-hook-form"
import { errorToHelperText } from "../../../common/forms/errorToHelperText"
import type { ConnectorSelectorProps } from "../../../connectors/ConnectorSelector"
import type {
  LibrarySyncFormData,
  LibrarySyncFormInternalProps,
} from "../types"
import {
  buildLibrarySyncSubmitPayload,
  type FormDefaultsSource,
  getLibrarySyncFormBaseDefaults,
} from "./librarySyncFormHelpers"
import { toConnectorConnection } from "./connectorConnection"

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
 * The form of a library sync for a source that signs in with a connector, and
 * that covers Everything or the folders and files that the user picks. The
 * source builds the form from `LibrarySyncFormLayout`, `ConnectorSelector` and
 * `LibrarySyncLocations`, with the props that this returns. `connect` signs in
 * with the selected connector. A new connector clears the picks and the
 * directives.
 */
export function useConnectorLibrarySyncForm<Session, Location>({
  librarySync,
  onSubmit,
  connect,
}: {
  librarySync?: ConnectorLibrarySync<Location>
  onSubmit: LibrarySyncFormInternalProps["onSubmit"]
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
  const connectorSelector: Omit<ConnectorSelectorProps, "connectorType"> = {
    ...connectorField,
    onChange: function selectConnector(event) {
      locationsField.onChange([])
      directivesField.onChange([])
      connectorField.onChange(event)
    },
    helperText: connectorFieldState.invalid
      ? errorToHelperText(connectorFieldState.error)
      : undefined,
    error: connectorFieldState.invalid,
  }

  return {
    control,
    submit: handleSubmit(function submitLibrarySync(data) {
      const data_v2: ConnectorLibrarySyncData<Location> = {
        connectorId: data.connectorId,
        everything: data.everything,
        items: data.locations,
      }

      onSubmit({
        ...buildLibrarySyncSubmitPayload(data, data_v2),
        directives: data.directives,
      })
    }),
    connectorSelector,
    connectorId: connectorField.value,
    locations: {
      connection: toConnectorConnection(connectorField.value, connect),
      everything: {
        isChecked: everythingField.value,
        onChange: everythingField.onChange,
      },
      locations: locationsField.value,
      onLocationsChange: locationsField.onChange,
      directives: {
        stored: directivesField.value,
        onChange: directivesField.onChange,
      },
      error: locationsFieldState.error?.message,
    },
  }
}
