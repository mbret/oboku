import { useLingui } from "@lingui/react/macro"
import { memo } from "react"
import { type PathParam, useParams } from "react-router"
import { useMutation } from "@tanstack/react-query"
import { useSignalValue } from "reactjrx"
import { BookSelectionView } from "../../../../books/BookSelectionView"
import {
  useAddShelfToBook,
  useRemoveShelfFromBook,
} from "../../../../books/helpers"
import { useShelf } from "../../../../shelves/useShelf"
import { useShelfBookIds } from "../../../../shelves/useShelfBookIds"
import { useShelfComputedMetadata } from "../../../../shelves/useShelfComputedMetadata"
import { useIsShelfProtected } from "../../../../shelves/useIsShelfProtected"
import { notify } from "../../../../notifications/toasts"
import { NotFoundPage } from "../../../../common/NotFoundPage"
import { Page } from "../../../../common/Page"
import { TopBarNavigation } from "../../../../navigation/TopBarNavigation"
import {
  libraryStateSignal,
  selectIsLibraryUnlocked,
} from "../../../../library/books/states"
import { ProtectedContentGuard } from "../../../../library/ProtectedContentGuard"
import type { ROUTES } from "../../../../navigation/routes"

const withoutGlobalErrorToast = { meta: { suppressGlobalErrorToast: true } }

export const ShelfBooksScreen = memo(function ShelfBooksScreen() {
  const { t } = useLingui()
  const { id: shelfId } = useParams<PathParam<typeof ROUTES.SHELF_BOOKS>>()
  const { data: shelf } = useShelf({ id: shelfId })
  const { data: bookIds } = useShelfBookIds(shelfId)
  const metadata = useShelfComputedMetadata(shelf)
  const { data: isShelfProtected } = useIsShelfProtected(shelf)
  const isLibraryUnlocked = useSignalValue(
    libraryStateSignal,
    selectIsLibraryUnlocked,
  )
  const { mutateAsync: addShelfToBook } = useAddShelfToBook(
    withoutGlobalErrorToast,
  )
  const { mutateAsync: removeShelfFromBook } = useRemoveShelfFromBook(
    withoutGlobalErrorToast,
  )

  const { mutate: save, isPending: isSaving } = useMutation({
    mutationFn: async ({
      toAdd,
      toRemove,
    }: {
      toAdd: string[]
      toRemove: string[]
    }) => {
      if (!shelfId) return
      await Promise.all([
        ...toAdd.map((bookId) => addShelfToBook({ _id: bookId, shelfId })),
        ...toRemove.map((bookId) =>
          removeShelfFromBook({ _id: bookId, shelfId }),
        ),
      ])
    },
    onSuccess: () => {
      notify("actionSuccess")
    },
  })

  if (!shelfId || shelf === null) return <NotFoundPage />

  /**
   * A shelf is protected when at least one of its books carries a
   * protected tag. While the library is locked, `useBooks()` filters
   * those books out, so the management screen would silently operate on
   * a partial set (hidden persisted selection, misleading counters,
   * partial saves). Gate the screen behind a global unlock until we
   * confirm the shelf is fully visible.
   */
  const isLocked = !!isShelfProtected && !isLibraryUnlocked
  const shelfTitle = metadata.title

  return (
    <Page sx={{ overflow: "hidden" }} bottomGutter={false}>
      <TopBarNavigation title={t`Manage ${shelfTitle} books`} showBack />
      {isLocked ? (
        <ProtectedContentGuard
          title={t`This shelf contains protected books`}
          description={t`Unlock protected contents to view and manage every book on this shelf.`}
        />
      ) : (
        <BookSelectionView
          persistedBookIds={bookIds}
          entityKey={shelfId}
          isSaving={isSaving}
          onSave={save}
        />
      )}
    </Page>
  )
})
