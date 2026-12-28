import { plural, t } from "@lingui/core/macro"
import { useMutation$ } from "reactjrx"
import { useRemoveAllDownloadedFiles } from "../download/useRemoveAllDownloadedFiles"
import { from, of } from "rxjs"

export const useRemoveAllDownloads = () => {
  const { mutateAsync: deleteAllDownloadedFiles } =
    useRemoveAllDownloadedFiles()

  return useMutation$({
    mutationFn: ({ fileIdsWithoutBook }: { fileIdsWithoutBook: string[] }) => {
      const fileCount = fileIdsWithoutBook.length
      const question = t`Are you sure you want to delete all downloads at once?`
      const filesWithoutBookNotice = t`${plural(fileCount, {
        one: "This includes # file not linked to your current library.",
        other: "This includes # files not linked to your current library.",
      })}`
      const lostFilesWarning = t`Files that another account added from this device cannot be downloaded again.`
      const isConfirmed = confirm(
        fileCount > 0
          ? `${question} ${filesWithoutBookNotice} ${lostFilesWarning}`
          : question,
      )

      if (isConfirmed) {
        return from(deleteAllDownloadedFiles({ fileIdsWithoutBook }))
      }

      return of(null)
    },
  })
}
