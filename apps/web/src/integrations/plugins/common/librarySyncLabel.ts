import type { I18n } from "@lingui/core"
import { msg, plural } from "@lingui/core/macro"
import type { LocationsLibrarySyncData } from "@oboku/shared"

/**
 * `label` with the count of locations that a library sync picks. A library
 * sync of Everything, or with no pick, shows `label` alone.
 */
export const getLabelWithLocations = (
  label: string,
  { everything = false, items = [] }: LocationsLibrarySyncData<unknown>,
  i18n: I18n,
) => {
  const locationCount = items.length
  const isCountingPicks = !everything && locationCount > 0

  return isCountingPicks
    ? i18n._(
        msg`${label} (${plural(locationCount, {
          one: "# location",
          other: "# locations",
        })})`,
      )
    : label
}

export const getHostname = (urlValue: string) => {
  const trimmedUrlValue = urlValue.trim()

  return URL.canParse(trimmedUrlValue)
    ? new URL(trimmedUrlValue).hostname || undefined
    : undefined
}
