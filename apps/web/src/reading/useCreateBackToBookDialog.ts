import { t } from "@lingui/core/macro"
import { generatePath, useNavigate } from "react-router"
import { map } from "rxjs"
import { useMutation$ } from "reactjrx"
import { ROUTES } from "../navigation/routes"
import { fromCreateDialog } from "../common/dialogs/fromCreateDialog"

export const useCreateBackToBookDialog = () => {
  const navigate = useNavigate()

  return useMutation$({
    mutationFn: ({ bookId, title }: { bookId: string; title?: string }) => {
      const bookTitle =
        title ?? t({ message: "unknown", context: "book title" })

      return fromCreateDialog({
        title: t`Take me back to my book`,
        message: t`You were reading "${bookTitle}" the last time you used this device. Do you want to go back to reading?`,
        cancellable: true,
      }).pipe(
        map(() => {
          navigate(generatePath(ROUTES.READER, { id: bookId }))
        }),
      )
    },
  })
}
