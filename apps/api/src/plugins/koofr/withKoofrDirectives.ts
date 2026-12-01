import type { KoofrLibrarySyncDirectives, KoofrLocation } from "@oboku/shared"
import type { SynchronizeAbleItem } from "../types.js"

/** Koofr ignores the case of paths, so a stored path matches in any case. */
const toDirectivesKey = ({ mountId, path }: KoofrLocation) =>
  `${mountId}:${path.toLowerCase()}`

/** The sync items with the directives that the library sync stores for them. */
export const withKoofrDirectives = (
  items: ReadonlyArray<SynchronizeAbleItem<"koofr">>,
  storedDirectives: ReadonlyArray<KoofrLibrarySyncDirectives>,
): SynchronizeAbleItem<"koofr">[] => {
  const directivesByKey = new Map(
    storedDirectives.map(function toDirectivesEntry({
      directives,
      ...location
    }) {
      return [toDirectivesKey(location), directives]
    }),
  )

  const withItemDirectives = (
    item: SynchronizeAbleItem<"koofr">,
  ): SynchronizeAbleItem<"koofr"> => {
    const directives = directivesByKey.get(
      toDirectivesKey({
        mountId: item.linkData.mountId,
        path: item.linkData.filePath,
      }),
    )

    return {
      ...item,
      ...(directives ? { directives } : {}),
      ...(item.items ? { items: item.items.map(withItemDirectives) } : {}),
    }
  }

  return items.map(withItemDirectives)
}
