/**
 * The part of a library sync's `data_v2` that says what it covers: the folders
 * and files picked in `items`, or, with `everything`, what the source lists
 * for Everything. With `everything`, the sync ignores `items`.
 */
export type LocationsLibrarySyncData<Location> = {
  everything?: boolean
  items?: ReadonlyArray<Location>
}

/** The library sync covers Everything, or at least one pick. */
export const isEverythingOrPicked = ({
  everything,
  items,
}: LocationsLibrarySyncData<unknown>) =>
  everything === true || (items?.length ?? 0) > 0
