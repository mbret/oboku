import type { I18n, MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import {
  type BookMetadataFields,
  type BOOK_METADATA_FIELDS_BY_PROVIDER,
  type ReadonlyBookMetadataFields,
  assertNever,
} from "@oboku/shared"
import { formatDate, formatFileSize } from "../../../i18n/format"

export const formatList = (
  values: readonly string[] | undefined,
): string | undefined => (values?.length ? values.join(", ") : undefined)

export const formatBookMetadataDate = (
  date: ReadonlyBookMetadataFields["date"],
  i18n: I18n,
): string | undefined => {
  if (!date) return undefined
  const { year, month, day } = date
  if (year !== undefined && month !== undefined && day !== undefined) {
    return formatDate(
      new Date(year, month - 1, day),
      { dateStyle: "medium" },
      i18n,
    )
  }
  if (year !== undefined && month !== undefined) {
    return formatDate(
      new Date(year, month - 1),
      {
        year: "numeric",
        month: "long",
      },
      i18n,
    )
  }
  if (year !== undefined) {
    return `${year}`
  }
  return undefined
}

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
  i18n: I18n,
): string | undefined => {
  if (!fields) return undefined

  switch (field) {
    case "authors":
    case "languages":
    case "subjects":
      return formatList(fields[field])
    case "date":
      return formatBookMetadataDate(fields[field], i18n)
    case "size":
      // `LinkMetadata.size` is stored as a string; formatFileSize also
      // tolerates numbers in case a future provider widens that.
      return formatFileSize(fields[field], i18n)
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
