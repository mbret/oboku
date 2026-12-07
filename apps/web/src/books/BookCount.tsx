import { Plural } from "@lingui/react/macro"

/**
 * "1 book" or "N books" in the user's language, or a non-breaking space while
 * the count is unknown, so the line keeps its height.
 */
export function BookCount({ count }: { count: number | undefined }) {
  if (count === undefined) return " "

  return <Plural value={count} one="# book" other="# books" />
}
