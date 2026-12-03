import { useObserve } from "reactjrx"
import { useDatabase } from "../rxdb/RxDbProvider"
import { tap } from "rxjs"
import { useRemoveDownloadFile } from "./useRemoveDownloadFile"
import { retryAndLogError } from "../common/rxjs/operators"

export const useRemoveDownloadWhenBookIsNotInterested = () => {
  const { db } = useDatabase()
  const { mutate: removeDownloadFile } = useRemoveDownloadFile()

  useObserve(
    function observeBooksMarkedNotInterested() {
      return db?.book.$.pipe(
        tap((changes) => {
          if (
            changes.documentData.isNotInterested &&
            !changes.previousDocumentData?.isNotInterested
          ) {
            removeDownloadFile({ bookId: changes.documentData._id })
          }
        }),
        retryAndLogError(),
      )
    },
    [db],
  )
}
