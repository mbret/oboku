import { t } from "@lingui/core/macro"
import {
  getShelfFolders,
  isEverythingOrPicked,
  type LocationsLibrarySyncData,
  type MetadataFileDownloadOverride,
  type ShelfFolders,
  type StoredDirectives,
} from "@oboku/shared"
import type { LibrarySyncSubmitPayload } from "../types"

/**
 * Minimal subset of a library sync document needed to seed a plugin form. All
 * fields are optional so the same helper works for both create (no
 * `librarySync`) and edit flows.
 */
export type FormDefaultsSource = {
  readonly name?: string | null
  readonly tags?: readonly string[]
  readonly metadataFileDownloadEnabled?: boolean | null
  readonly shelfFolders?: ShelfFolders | null
}

/**
 * Shared base of `defaultValues` for every plugin's library sync form (name,
 * tags, metadata-policy override, shelf folders). Plugins spread the result
 * alongside their own source-specific fields, e.g.
 *
 * ```ts
 * defaultValues: {
 *   ...getLibrarySyncFormBaseDefaults(librarySync),
 *   folderId: librarySync?.data_v2?.folderId ?? "",
 * }
 * ```
 */
export const getLibrarySyncFormBaseDefaults = (
  librarySync?: FormDefaultsSource,
): {
  name: string
  tags: string[]
  metadataFileDownloadEnabled: MetadataFileDownloadOverride
  shelfFolders: ShelfFolders
} => ({
  name: librarySync?.name ?? "",
  tags: [...(librarySync?.tags ?? [])],
  metadataFileDownloadEnabled: librarySync?.metadataFileDownloadEnabled ?? null,
  shelfFolders: librarySync ? getShelfFolders(librarySync) : "every-folder",
})

/**
 * Assembles the submit payload from a plugin form's `data` and source
 * specific `data_v2`. Lets each plugin focus on its own `data_v2` shape and
 * keeps the shared base fields in one place.
 */
export const buildLibrarySyncSubmitPayload = (
  data: ReturnType<typeof getLibrarySyncFormBaseDefaults>,
  data_v2: Record<string, unknown>,
): LibrarySyncSubmitPayload => ({
  name: data.name,
  tags: data.tags,
  metadataFileDownloadEnabled: data.metadataFileDownloadEnabled,
  shelfFolders: data.shelfFolders,
  data_v2,
})

/** A library sync that covers Everything or the locations that the user picks. */
export type LocationsLibrarySync<Location> = FormDefaultsSource & {
  readonly directives?: ReadonlyArray<StoredDirectives>
  readonly data_v2?: Readonly<LocationsLibrarySyncData<Location>>
}

/** The fields of a form that `LibrarySyncLocations` fills. */
export type LocationsFormFields<Location> = {
  everything: boolean
  locations: Location[]
  directives: StoredDirectives[]
}

export const getLocationsFormDefaults = <Location>(
  librarySync?: LocationsLibrarySync<Location>,
): LocationsFormFields<Location> => ({
  everything: librarySync?.data_v2?.everything ?? false,
  locations: [...(librarySync?.data_v2?.items ?? [])],
  directives: [...(librarySync?.directives ?? [])],
})

export const toLocationsLibrarySyncData = <Location>({
  everything,
  locations,
}: Pick<
  LocationsFormFields<Location>,
  "everything" | "locations"
>): LocationsLibrarySyncData<Location> => ({ everything, items: locations })

export function validateEverythingOrPicked(
  locations: ReadonlyArray<unknown>,
  { everything }: { everything: boolean },
) {
  return (
    isEverythingOrPicked({ everything, items: locations }) ||
    t`Pick at least one folder or file, or check Everything.`
  )
}
