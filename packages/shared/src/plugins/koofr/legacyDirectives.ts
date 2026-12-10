import { z } from "zod"
import type { StoredDirectives } from "../../db/docTypes"
import { toItemIdentity } from "../../sync/itemIdentity"

const legacyKoofrDataSchema = z.object({
  connectorId: z.string(),
  directives: z.array(z.unknown()),
})

const legacyKoofrDirectivesSchema = z.object({
  mountId: z.string(),
  path: z.string(),
  directives: z.array(z.string()),
})

/**
 * The directives that app versions before `directives` stored in the
 * `data_v2.directives` of a Koofr library sync, as entries of `directives`.
 * It leaves out a malformed entry, and every entry when the library sync has
 * no connector.
 *
 * TODO: drop once the app versions before `directives` are out of use, and
 * the API has moved every Koofr library sync's directives.
 */
export const toStoredDirectivesOfLegacyKoofrData = (
  data: unknown,
): StoredDirectives[] => {
  const legacyData = legacyKoofrDataSchema.safeParse(data)

  if (!legacyData.success) return []

  const { connectorId, directives } = legacyData.data

  return directives.flatMap(function toStoredDirectives(entry) {
    const legacyEntry = legacyKoofrDirectivesSchema.safeParse(entry)
    const target =
      legacyEntry.success &&
      toItemIdentity("koofr", {
        connectorId,
        mountId: legacyEntry.data.mountId,
        filePath: legacyEntry.data.path,
      })

    return legacyEntry.success && target
      ? [{ target, directives: legacyEntry.data.directives }]
      : []
  })
}
