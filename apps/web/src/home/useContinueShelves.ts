import type { ShelfDocType, MongoQueryLogicalIn } from "@oboku/shared"
import { useShelves } from "../shelves/useShelves"

export const useContinueShelves = () => {
  const data = useShelves({
    isNotInterested: "none",
    readingState: "ongoing",
    queryObj: {
      selector: {
        type: {
          $in: ["shelve", null] satisfies MongoQueryLogicalIn<
            ShelfDocType["type"]
          >,
        },
      },
    },
  })

  return data
}
