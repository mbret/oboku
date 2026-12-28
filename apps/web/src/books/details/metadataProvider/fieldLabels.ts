import { msg } from "@lingui/core/macro"

/**
 * Universal labels for {@link BookMetadata} fields. Shared across provider
 * content components since "Title" / "Authors" / etc. mean the same thing
 * regardless of which provider produced the value.
 */
export const BOOK_METADATA_FIELD_LABELS = {
  title: msg`Title`,
  authors: msg`Authors`,
  description: msg`Description`,
  rating: msg`Rating`,
  coverLink: msg`Cover address`,
  coverConfidence: msg`Cover origin`,
  pageCount: msg`Page count`,
  contentType: msg`Content type`,
  date: msg`Date`,
  size: msg`Size`,
  languages: msg`Languages`,
  subjects: msg`Subjects`,
  publisher: msg`Publisher`,
  rights: msg`Rights`,
  modifiedAt: msg`Modified at`,
  series: msg({ message: "Series", context: "series of a book" }),
} as const
