import type createNano from "nano"
import { findOne } from "./dbHelpers.js"
import { findProtectedTagIds } from "./findProtectedTagIds.js"

/**
 * A shelf is considered protected when at least one of its books carries
 * a protected tag. Mirrors `isBookProtected` from `@oboku/shared`, but
 * resolves through the shelf's `books` array.
 */
export const isShelfProtected = async (
  db: createNano.DocumentScope<unknown>,
  shelf: { books: string[] },
) => {
  if (!shelf.books.length) return false

  const protectedTagIds = await findProtectedTagIds(db)

  if (!protectedTagIds.length) return false

  const protectedBook = await findOne(
    "book",
    {
      selector: {
        _id: { $in: shelf.books },
        tags: { $in: protectedTagIds },
      },
      fields: ["_id"],
    },
    { db },
  )

  return protectedBook !== null
}
