import { useRemoveDownloadFile } from "./useRemoveDownloadFile"
import { combineLatest, defaultIfEmpty, from, switchMap } from "rxjs"
import { getLatestDatabase } from "../rxdb/RxDbProvider"
import { useMutation$ } from "reactjrx"
import { partitionDownloadedBooks } from "./partitionDownloadedBooks"

export const useRemoveAllDownloadedFiles = () => {
  const { mutateAsync: removeDownloadFile } = useRemoveDownloadFile()

  return useMutation$({
    mutationFn: ({ fileIdsWithoutBook }: { fileIdsWithoutBook: string[] }) =>
      getLatestDatabase().pipe(
        switchMap((db) => from(partitionDownloadedBooks(db))),
        switchMap(({ removable }) =>
          combineLatest(
            [...removable.map(({ _id }) => _id), ...fileIdsWithoutBook].map(
              (bookId) => from(removeDownloadFile({ bookId })),
            ),
          ),
        ),
        defaultIfEmpty(null),
      ),
  })
}
