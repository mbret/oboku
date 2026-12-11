import type { StoredDirectives } from "../db/docTypes"
import { toItemIdentityKey } from "./itemIdentity"

const toTargetKey = ({ target }: StoredDirectives) => toItemIdentityKey(target)

/**
 * `stored` where each entry of `entries` replaces the stored entry for the
 * same target, or is added when `stored` has none. The other stored entries
 * stay.
 */
export const upsertDirectivesByTarget = (
  stored: ReadonlyArray<StoredDirectives>,
  entries: ReadonlyArray<StoredDirectives>,
): StoredDirectives[] => {
  const upsertedTargetKeys = new Set(entries.map(toTargetKey))

  return [
    ...stored.filter((entry) => !upsertedTargetKeys.has(toTargetKey(entry))),
    ...entries,
  ]
}
