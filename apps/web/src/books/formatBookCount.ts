/**
 * "1 book" or "N books", or a non-breaking space while the count is unknown,
 * so the line keeps its height.
 */
export const formatBookCount = (count: number | undefined) => {
  if (count === undefined) return " "

  return count === 1 ? "1 book" : `${count} books`
}
