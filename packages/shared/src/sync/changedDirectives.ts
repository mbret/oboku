import type { StoredDirectives } from "../db/docTypes"
import { toItemIdentityKey } from "./itemIdentity"

const toTargetKey = ({ target }: StoredDirectives) => toItemIdentityKey(target)

/**
 * `stored` with each entry of `changed` in place of the entry it holds for
 * the same item. An entry of `changed` with no directives removes that entry.
 */
export const withChangedDirectives = (
  stored: ReadonlyArray<StoredDirectives>,
  changed: ReadonlyArray<StoredDirectives>,
): StoredDirectives[] => {
  const changedTargetKeys = new Set(changed.map(toTargetKey))

  return [
    ...stored.filter((entry) => !changedTargetKeys.has(toTargetKey(entry))),
    ...changed.filter(({ directives }) => directives.length > 0),
  ]
}
