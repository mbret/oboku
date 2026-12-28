import { useController, useForm, useWatch } from "react-hook-form"
import type {
  LibrarySyncFormData,
  LibrarySyncFormInternalProps,
} from "../types"
import {
  buildLibrarySyncSubmitPayload,
  getLibrarySyncFormBaseDefaults,
  getLocationsFormDefaults,
  type LocationsFormFields,
  type LocationsLibrarySync,
  toLocationsLibrarySyncData,
  validateEverythingOrPicked,
} from "./librarySyncFormHelpers"
import type { LibrarySyncConnection } from "./useLibrarySyncSession"

/**
 * The form of a library sync for a source that signs in without a connector,
 * such as with OAuth, and that covers Everything or the folders and files
 * that the user picks. The source builds the form from
 * `LibrarySyncFormLayout` and `LibrarySyncLocations`, with the props that
 * this returns. `useConnectorLibrarySyncForm` is the form of a source that
 * signs in with a connector.
 */
export function useLocationsLibrarySyncForm<Session, Location>({
  librarySync,
  onSubmit,
  connection,
}: {
  librarySync?: LocationsLibrarySync<Location>
  onSubmit: LibrarySyncFormInternalProps["onSubmit"]
  connection: LibrarySyncConnection<Session>
}) {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const { control, handleSubmit } = useForm<
    LibrarySyncFormData<LocationsFormFields<Location>>
  >({
    mode: "onSubmit",
    defaultValues: {
      ...getLibrarySyncFormBaseDefaults(librarySync),
      ...getLocationsFormDefaults(librarySync),
    },
  })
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
  const shelfFolders = useWatch({ control, name: "shelfFolders" })

  return {
    control,
    submit: handleSubmit(function submitLibrarySync(data) {
      onSubmit({
        ...buildLibrarySyncSubmitPayload(
          data,
          toLocationsLibrarySyncData(data),
        ),
        directives: data.directives,
      })
    }),
    locations: {
      connection,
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
      shelfFolders,
      error: locationsFieldState.error?.message,
    },
  }
}
