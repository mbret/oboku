import { memo } from "react"
import { type PathParam, useParams } from "react-router"
import { useMutation } from "@tanstack/react-query"
import { AddRounded } from "@mui/icons-material"
import { IconButton } from "@mui/material"
import { useLingui } from "@lingui/react/macro"
import type { ShelfDocType } from "@oboku/shared"
import type { DeepReadonlyObject } from "rxdb"
import { NotFoundPage } from "../../../../common/NotFoundPage"
import { Page } from "../../../../common/Page"
import { TopBarNavigation } from "../../../../navigation/TopBarNavigation"
import {
  useAddShelfToBook,
  useRemoveShelfFromBook,
} from "../../../../books/helpers"
import { useBook } from "../../../../books/states"
import { useShelves } from "../../../../shelves/useShelves"
import { SelectableShelfList } from "../../../../shelves/lists/SelectableShelfList"
import { getShelfComputedMetadata } from "../../../../shelves/getShelfComputedMetadata"
import { openAddShelfDialog } from "../../../../shelves/AddShelfDialog"
import { EntitySelectionView } from "../../../../common/selection"
import { notify } from "../../../../notifications/toasts"
import type { ROUTES } from "../../../../navigation/routes"

const getShelfSearchableText = (shelf: DeepReadonlyObject<ShelfDocType>) =>
  getShelfComputedMetadata(shelf).title ?? ""

const EMPTY_SHELVES: DeepReadonlyObject<ShelfDocType>[] = []
const listStyle = { flex: 1 }
const withoutGlobalErrorToast = { meta: { suppressGlobalErrorToast: true } }

export const BookShelvesScreen = memo(function BookShelvesScreen() {
  const { t } = useLingui()
  const { id: bookId } = useParams<PathParam<typeof ROUTES.BOOK_SHELVES>>()
  const { data: shelves = EMPTY_SHELVES } = useShelves()
  const { data: book } = useBook({ id: bookId })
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
      if (!bookId) return
      await Promise.all([
        ...toAdd.map((shelfId) => addShelfToBook({ _id: bookId, shelfId })),
        ...toRemove.map((shelfId) =>
          removeShelfFromBook({ _id: bookId, shelfId }),
        ),
      ])
    },
    onSuccess: () => {
      notify("actionSuccess")
    },
  })

  if (!bookId || book === null) return <NotFoundPage />

  return (
    <Page sx={{ overflow: "hidden" }} bottomGutter={false}>
      <TopBarNavigation title={t`Manage shelves`} showBack />
      <EntitySelectionView
        searchPlaceholder={t`Search shelves…`}
        searchAriaLabel={t`Search shelves`}
        items={shelves}
        persistedIds={book?.collections}
        entityKey={bookId}
        getSearchableText={getShelfSearchableText}
        isSaving={isSaving}
        onSave={save}
        toolbarActions={
          <IconButton
            onClick={openAddShelfDialog}
            color="primary"
            disabled={isSaving}
            aria-label={t`Create a new shelf`}
          >
            <AddRounded />
          </IconButton>
        }
        renderList={({ filteredIds, selectedItems, toggleSelection }) => (
          <SelectableShelfList
            style={listStyle}
            data={filteredIds}
            selected={selectedItems}
            onItemClick={({
              id: shelfId,
            }: {
              id: string
              selected: boolean
            }) => {
              toggleSelection(shelfId)
            }}
          />
        )}
      />
    </Page>
  )
})
