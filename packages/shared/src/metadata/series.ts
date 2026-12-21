import {
  identifierValue,
  type ResolvedCollection,
} from "@prose-reader/archive-reader"
import { normalizeForComparison } from "@prose-reader/metadata-fetcher"
import type { DeepReadonly } from "./fields"

/**
 * Which series an entry of a book's `series` is: `googlebooks:<seriesId>`
 * for a series Google Books identifies, else `name:<name key>`.
 */
export type SeriesKey = `googlebooks:${string}` | `name:${string}`

const getGoogleBooksSeriesId = (series: DeepReadonly<ResolvedCollection>) =>
  identifierValue(series.identifiers, "GoogleBooks")

/** Whether a catalog identifies the series, whatever its name. */
export const isIdentifiedSeries = (series: DeepReadonly<ResolvedCollection>) =>
  getGoogleBooksSeriesId(series) !== undefined

/**
 * The key of the series an entry states. An identified series is keyed by
 * its id alone, so it never shares a key with another series. A series
 * stated by its name only shares its key with every series whose name
 * differs by case, accents, punctuation or spaces: `Spider-Man`,
 * `spider man` and `Spiderman` are one series. An entry that states neither,
 * such as a position alone, belongs to no series.
 */
export const getSeriesKey = (
  series: DeepReadonly<ResolvedCollection>,
): SeriesKey | undefined => {
  const googleBooksSeriesId = getGoogleBooksSeriesId(series)

  if (googleBooksSeriesId !== undefined) {
    return `googlebooks:${googleBooksSeriesId}`
  }

  const nameKey = normalizeForComparison(series.name ?? "").replaceAll(" ", "")

  return nameKey ? `name:${nameKey}` : undefined
}
