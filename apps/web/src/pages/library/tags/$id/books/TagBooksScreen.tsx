import { useLingui } from "@lingui/react/macro"
import { memo } from "react"
import { type PathParam, useParams } from "react-router"
import { useMutation } from "@tanstack/react-query"
import { useSignalValue } from "reactjrx"
import { BookSelectionView } from "../../../../../books/BookSelectionView"
import {
  useAddTagToBook,
  useRemoveTagFromBook,
} from "../../../../../books/helpers"
import { useTag } from "../../../../../tags/helpers"
import { useTagBookIds } from "../../../../../tags/useTagBookIds"
import { notify } from "../../../../../notifications/toasts"
import { NotFoundPage } from "../../../../../common/NotFoundPage"
import { Page } from "../../../../../common/Page"
import { TopBarNavigation } from "../../../../../navigation/TopBarNavigation"
import {
  libraryStateSignal,
  selectIsLibraryUnlocked,
} from "../../../../../library/books/states"
import { ProtectedContentGuard } from "../../../../../library/ProtectedContentGuard"
import type { ROUTES } from "../../../../../navigation/routes"

const withoutGlobalErrorToast = { meta: { suppressGlobalErrorToast: true } }

export const TagBooksScreen = memo(function TagBooksScreen() {
  const { t } = useLingui()
  const { id: tagId } = useParams<PathParam<typeof ROUTES.TAG_BOOKS>>()
  const { data: tag } = useTag(tagId)
  const { data: bookIds } = useTagBookIds(tagId)
  const isLibraryUnlocked = useSignalValue(
    libraryStateSignal,
    selectIsLibraryUnlocked,
  )
  const { mutateAsync: addTagToBook } = useAddTagToBook(withoutGlobalErrorToast)
  const { mutateAsync: removeTagFromBook } = useRemoveTagFromBook(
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
      if (!tagId) return
      await Promise.all([
        ...toAdd.map((bookId) => addTagToBook({ _id: bookId, tagId })),
        ...toRemove.map((bookId) => removeTagFromBook({ _id: bookId, tagId })),
      ])
    },
    onSuccess: () => {
      notify("actionSuccess")
    },
  })

  if (!tagId || tag === null) return <NotFoundPage />

  /**
   * Managing a protected tag while the library is locked is a footgun:
   * `useBooks()` filters protected books out, so the persisted selection
   * (which comes from `useTagBookIds` and includes protected ids) ends up
   * partially invisible — counters, "select all", and saves all operate
   * on the visible slice only. Gate the screen behind a global unlock
   * so the user manages the full set or nothing.
   */
  const isLocked = !!tag?.isProtected && !isLibraryUnlocked
  const tagName = tag?.name ?? ""

  return (
    <Page sx={{ overflow: "hidden" }} bottomGutter={false}>
      <TopBarNavigation title={t`Manage ${tagName} books`} showBack />
      {isLocked ? (
        <ProtectedContentGuard
          title={t`This tag is protected`}
          description={t`Unlock protected contents to view and manage every book in this tag.`}
        />
      ) : (
        <BookSelectionView
          persistedBookIds={bookIds}
          entityKey={tagId}
          isSaving={isSaving}
          onSave={save}
        />
      )}
    </Page>
  )
})
