import { getLatestDatabase } from "../rxdb/RxDbProvider"
import { from, mergeMap } from "rxjs"
import type { UpdateQuery } from "rxdb"
import type { BookDocType } from "@oboku/shared"
import { useMutation$ } from "reactjrx"

export const useUpdateShelfBooks = () => {
  return useMutation$({
    mutationFn: ({
      id,
      updateObj,
    }: {
      id: string
      updateObj: UpdateQuery<BookDocType>
    }) =>
      getLatestDatabase().pipe(
        mergeMap((database) =>
          from(
            database.book
              .find({ selector: { collections: { $in: [id] } } })
              .update(updateObj),
          ),
        ),
      ),
  })
}
