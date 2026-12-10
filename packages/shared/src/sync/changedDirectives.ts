import type { StoredDirectives } from "../db/docTypes"
import { toItemIdentityKey } from "./itemIdentity"

const toTargetKey = ({ target }: StoredDirectives) => toItemIdentityKey(target)

const toDirectivesKey = ({ directives }: StoredDirectives) =>
  JSON.stringify([...directives].sort())

/**
 * The entries of `edited` whose directives differ from the entry that
 * `stored` holds for the same item, and an entry with no directives for each
 * item of `stored` that `edited` no longer holds.
 */
export const toChangedDirectives = (
  stored: ReadonlyArray<StoredDirectives>,
  edited: ReadonlyArray<StoredDirectives>,
): StoredDirectives[] => {
  const storedDirectivesKeys = new Map(
    stored.map((entry) => [toTargetKey(entry), toDirectivesKey(entry)]),
  )
  const editedTargetKeys = new Set(edited.map(toTargetKey))
  const changedEntries = edited.filter(function isChanged(entry) {
    return (
      storedDirectivesKeys.get(toTargetKey(entry)) !== toDirectivesKey(entry)
    )
  })
  const removedEntries = stored
    .filter(function isRemoved(entry) {
      return !editedTargetKeys.has(toTargetKey(entry))
    })
    .map(({ target }) => ({ target, directives: [] }))

  return [...changedEntries, ...removedEntries]
}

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
