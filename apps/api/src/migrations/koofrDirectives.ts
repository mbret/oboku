import {
  type StoredDirectives,
  toItemIdentity,
  upsertDirectivesByTarget,
} from "@oboku/shared"
import type createNano from "nano"
import { isRecord } from "../http/isRecord.js"
import {
  type LibrarySyncDoc,
  migrateLibrarySyncs,
} from "./librarySyncMigration.js"
import type { KoofrDirectivesMigrationResponseDto } from "./migration.dto.js"

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string")

/**
 * A `{ mountId, path, directives }` entry of `data_v2.directives`, as an entry
 * of `directives`. `undefined` for a malformed entry or one with no
 * directives.
 */
const toStoredDirectives = (
  connectorId: string,
  entry: unknown,
): StoredDirectives | undefined => {
  if (!isRecord(entry)) return undefined

  const { mountId, path, directives } = entry
  const isWellFormed =
    typeof mountId === "string" &&
    typeof path === "string" &&
    isStringArray(directives)

  if (!isWellFormed || directives.length === 0) return undefined

  const target = toItemIdentity("koofr", {
    connectorId,
    mountId,
    filePath: path,
  })

  return target ? { target, directives } : undefined
}

/**
 * The library sync with the entries of `data_v2.directives` moved to
 * `directives`, each under the identity of its item, in place of the entry
 * that `directives` holds for the same item. It drops a malformed entry.
 *
 * `undefined` for a library sync with no connector: its items have no
 * identity, and it cannot sync.
 */
const toLibrarySyncWithMovedKoofrDirectives = (
  librarySync: LibrarySyncDoc,
): LibrarySyncDoc | undefined => {
  const { directives: legacyDirectives, ...data } = librarySync.data_v2 ?? {}
  const { connectorId } = data

  if (typeof connectorId !== "string" || !connectorId) return undefined

  const movedDirectives = Array.isArray(legacyDirectives)
    ? legacyDirectives.flatMap(function toMovedEntry(entry) {
        const storedDirectives = toStoredDirectives(connectorId, entry)

        return storedDirectives ? [storedDirectives] : []
      })
    : []

  return {
    ...librarySync,
    data_v2: data,
    directives: upsertDirectivesByTarget(
      librarySync.directives ?? [],
      movedDirectives,
    ),
  }
}

/**
 * Moves the directives that the Koofr library syncs store in
 * `data_v2.directives` to `directives`, where the sync reads them.
 */
export const migrateKoofrDirectives = (
  db: createNano.ServerScope,
): Promise<KoofrDirectivesMigrationResponseDto> =>
  migrateLibrarySyncs(db, {
    name: "Koofr directives to directives",
    type: "koofr",
    legacyField: "directives",
    toMigrated: toLibrarySyncWithMovedKoofrDirectives,
  })
