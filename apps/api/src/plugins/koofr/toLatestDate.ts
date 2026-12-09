/** The latest of ISO dates in UTC, which sort as text. */
export const toLatestDate = (isoDates: ReadonlyArray<string>) =>
  isoDates.toSorted().at(-1)
