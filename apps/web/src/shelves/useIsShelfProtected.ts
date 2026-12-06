import { type ShelfDocType, isBookProtected } from "@oboku/shared"
import type { DeepReadonlyObject } from "rxdb"
import { useBooks } from "../books/states"
import { useProtectedTagIds } from "../tags/helpers"

/**
 * A shelf is protected when at least one of its books carries a tag with
 * `isProtected: true`. Mirrors `useIsBookProtected` but resolves through the
 * shelf's `books` array.
 */
export const useIsShelfProtected = (
  shelf?: Pick<DeepReadonlyObject<ShelfDocType>, "books"> | null,
) => {
  const enabled = !!shelf
  const bookIds = shelf?.books

  const { data: protectedTagIds } = useProtectedTagIds({ enabled })
  const { data: books, ...rest } = useBooks({
    ids: bookIds,
    includeProtected: true,
    enabled,
  })

  const data =
    !enabled || protectedTagIds === undefined || books === undefined
      ? undefined
      : protectedTagIds.length === 0
        ? false
        : books.some((book) => isBookProtected(protectedTagIds, book))

  return { ...rest, data }
}
