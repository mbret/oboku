import type createNano from "nano"
import { findOne } from "./dbHelpers.js"
import { findProtectedTagIds } from "./findProtectedTagIds.js"

/** A shelf is protected when at least one of its books carries a protected tag. */
export const isShelfProtected = async (
  db: createNano.DocumentScope<unknown>,
  shelfId: string,
) => {
  const protectedTagIds = await findProtectedTagIds(db)

  if (!protectedTagIds.length) return false

  const protectedBook = await findOne(
    "book",
    {
      selector: {
        collections: { $elemMatch: { $eq: shelfId } },
        tags: { $in: protectedTagIds },
      },
      fields: ["_id"],
    },
    { db },
  )

  return protectedBook !== null
}
