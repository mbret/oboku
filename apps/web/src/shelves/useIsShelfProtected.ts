import { type ShelfDocType, isBookProtected } from "@oboku/shared"
import type { DeepReadonlyObject } from "rxdb"
import { useBooks } from "../books/states"
import { useProtectedTagIds } from "../tags/helpers"

/** A shelf is protected when at least one of its books carries a protected tag. */
export const useIsShelfProtected = (
  shelf?: Pick<DeepReadonlyObject<ShelfDocType>, "_id"> | null,
) => {
  const enabled = !!shelf

  const { data: protectedTagIds } = useProtectedTagIds({ enabled })
  const { data: books, ...rest } = useBooks({
    queryObj: { selector: { collections: { $in: shelf ? [shelf._id] : [] } } },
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
