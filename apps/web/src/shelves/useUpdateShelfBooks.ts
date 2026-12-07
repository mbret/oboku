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
            database.obokucollection
              .findOne({
                selector: {
                  _id: {
                    $eq: id,
                  },
                },
              })
              .exec(),
          ).pipe(
            mergeMap((shelf) => {
              if (!shelf) throw new Error("no item")

              return from(
                database.book
                  .find({
                    selector: {
                      _id: {
                        $in: shelf.books,
                      },
                    },
                  })
                  .update(updateObj),
              )
            }),
          ),
        ),
      ),
  })
}
