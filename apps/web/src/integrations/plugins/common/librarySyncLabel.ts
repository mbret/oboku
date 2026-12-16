import type { LocationsLibrarySyncData } from "@oboku/shared"

const getLocationCountLabel = (locationsCount: number) =>
  locationsCount === 1 ? "1 location" : `${locationsCount} locations`

/**
 * `label` with the count of locations that a library sync picks. A library
 * sync of Everything, or with no pick, shows `label` alone.
 */
export const getLabelWithLocations = (
  label: string,
  { everything = false, items = [] }: LocationsLibrarySyncData<unknown>,
) => {
  const isCountingPicks = !everything && items.length > 0

  return isCountingPicks
    ? `${label} (${getLocationCountLabel(items.length)})`
    : label
}

export const getHostname = (urlValue: string) => {
  const trimmedUrlValue = urlValue.trim()

  return URL.canParse(trimmedUrlValue)
    ? new URL(trimmedUrlValue).hostname || undefined
    : undefined
}
