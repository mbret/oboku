import type { MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import {
  type BookMetadataFields,
  type BOOK_METADATA_FIELDS_BY_PROVIDER,
  type DeepReadonly,
  type ReadonlyBookMetadataFields,
  assertNever,
  formatBytes,
  isIdentifiedSeries,
} from "@oboku/shared"
import type { ResolvedCollection } from "@prose-reader/archive-reader"

export const formatList = (
  values: readonly string[] | undefined,
): string | undefined => (values?.length ? values.join(", ") : undefined)

export const formatBookMetadataDate = (
  date: ReadonlyBookMetadataFields["date"],
): string | undefined => {
  if (!date) return undefined
  const { year, month, day } = date
  if (year !== undefined && month !== undefined && day !== undefined) {
    return new Date(`${year} ${month} ${day}`).toDateString()
  }
  if (year !== undefined && month !== undefined) {
    return `${year} ${month}`
  }
  if (year !== undefined) {
    return `${year}`
  }
  return undefined
}

/**
 * A series as `Berserk #3`. A series a catalog identifies without a name
 * shows `unnamedSeriesLabel` in place of the name, when one is given.
 */
export const formatSeries = (
  series: DeepReadonly<ResolvedCollection>,
  unnamedSeriesLabel?: string,
): string | undefined => {
  const nameLabel =
    series.name ?? (isIdentifiedSeries(series) ? unnamedSeriesLabel : undefined)
  const positionLabel =
    series.position === undefined ? undefined : `#${series.position}`
  const label = [nameLabel, positionLabel]
    .filter((part) => part !== undefined)
    .join(" ")

  return label || undefined
}

/** {@link formatSeries} for each series, as a list. */
export const formatSeriesList = (
  seriesList: ReadonlyBookMetadataFields["series"],
  unnamedSeriesLabel?: string,
): string | undefined =>
  formatList(
    seriesList
      ?.map((series) => formatSeries(series, unnamedSeriesLabel))
      .filter((label) => label !== undefined),
  )

/**
 * Union of every field name advertised by at least one metadata provider
 * variant. Derived from {@link BOOK_METADATA_FIELDS_BY_PROVIDER} so the two
 * cannot drift.
 */
export type BookMetadataFieldKey =
  (typeof BOOK_METADATA_FIELDS_BY_PROVIDER)[keyof typeof BOOK_METADATA_FIELDS_BY_PROVIDER][number]

const formatScalar = (
  value: string | number | undefined,
): string | undefined =>
  value === undefined || value === "" ? undefined : String(value)

/**
 * Names where a cover came from, since the two cases carry very different
 * weight: one is the container's own declaration, the other the first page
 * of an archive that declares none.
 */
export const coverConfidenceLabels: Record<
  NonNullable<BookMetadataFields["coverConfidence"]>,
  MessageDescriptor
> = {
  derived: msg`Declared by the file`,
  assumed: msg`First page`,
}

/**
 * Project a single metadata field into a short human-readable string for
 * caption-style previews. Returns `undefined` when the field is absent or
 * empty so callers can compose preference-ordered fallback lists.
 *
 * Each branch reads `fields[field]` AFTER `field` has been narrowed to a
 * literal, which is what lets TypeScript infer the per-field value type
 * without any casts.
 */
export const formatBookMetadataField = (
  fields: ReadonlyBookMetadataFields | undefined,
  field: BookMetadataFieldKey,
): string | undefined => {
  if (!fields) return undefined

  switch (field) {
    case "authors":
    case "languages":
    case "subjects":
      return formatList(fields[field])
    case "date":
      return formatBookMetadataDate(fields[field])
    case "series":
      return formatSeriesList(fields[field])
    case "size":
      // `LinkMetadata.size` is stored as a string; formatBytes also
      // tolerates numbers in case a future provider widens that.
      return formatBytes(fields[field])
    case "title":
    case "description":
    case "rating":
    case "coverLink":
    case "pageCount":
    case "contentType":
    case "isbn":
    case "publisher":
    case "rights":
    case "modifiedAt":
      return formatScalar(fields[field])
    default:
      // Adding a field to BOOK_METADATA_FIELDS_BY_PROVIDER without a branch
      // here will fail compilation rather than silently render blanks.
      return assertNever(field)
  }
}
