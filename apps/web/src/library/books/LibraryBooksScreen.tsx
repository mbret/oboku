import { Trans, useLingui } from "@lingui/react/macro"
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react"
import {
  BookList,
  BookSelectionAppBar,
  bookSelectionOverlay,
  SortByDialog,
} from "../../books/lists"
import { Button, Stack, Box } from "@mui/material"
import { LibraryFiltersDrawer } from "../LibraryFiltersDrawer"
import EmptyLibraryAsset from "../../assets/empty-library.svg"
import { EmptyList } from "../../common/lists/EmptyList"
import {
  libraryStateSignal,
  isUploadBookDrawerOpenedStateSignal,
} from "./states"
import { UploadBookDrawer } from "../UploadBookDrawer"
import { useLibraryBooks } from "./useLibraryBooks"
import { useSignalValue } from "reactjrx"
import { Toolbar } from "./Toolbar"
import { useResetFilters } from "./filters/useResetFilters"
import { uploadBookDialogOpenedSignal } from "../../upload/UploadBookDialog"
import { useHistorySelection } from "../../common/selection"
import { TopBarOverlayPortal } from "../../navigation/TopBarOverlay"

const EMPTY_BOOK_IDS: string[] = []

const bookListStyle = {
  height: "100%",
} satisfies CSSProperties

export const LibraryBooksScreen = memo(function LibraryBooksScreen() {
  const [isFiltersDrawerOpened, setIsFiltersDrawerOpened] = useState(false)
  const isUploadBookDrawerOpened = useSignalValue(
    isUploadBookDrawerOpenedStateSignal,
  )
  const { t } = useLingui()
  const [isSortingDialogOpened, setIsSortingDialogOpened] = useState(false)
  const library = useSignalValue(libraryStateSignal)
  const resetFilters = useResetFilters()
  const bookIds = useLibraryBooks()
  const books = bookIds ?? EMPTY_BOOK_IDS
  const {
    clearSelection,
    isSelectionMode,
    selectAll,
    selectedIds: selectedBookIds,
    selectedItems: selectedBooks,
    startSelection,
    toggleSelection,
  } = useHistorySelection(bookSelectionOverlay, bookIds)

  let numberOfFiltersApplied = 0

  if ((library.tags.length || 0) > 0) numberOfFiltersApplied++
  if ((library.readingStates.length || 0) > 0) numberOfFiltersApplied++
  if (library.downloadState !== undefined) numberOfFiltersApplied++
  if (library.isNotInterested === "only") numberOfFiltersApplied++

  const addBookButton = useMemo(
    () => (
      <Button
        fullWidth
        variant="outlined"
        onClick={() => {
          isUploadBookDrawerOpenedStateSignal.update(true)
        }}
      >
        <Trans>Add a new book</Trans>
      </Button>
    ),
    [],
  )

  const listHeader = useMemo(
    () => (
      <Box
        sx={{
          p: 2,
          pt: 1,
        }}
      >
        {addBookButton}
      </Box>
    ),
    [addBookButton],
  )

  const bookListRenderHeader = useCallback(() => listHeader, [listHeader])

  useEffect(() => () => isUploadBookDrawerOpenedStateSignal.update(false), [])

  return (
    <Stack
      style={{
        flex: 1,
        overflow: "hidden",
      }}
    >
      <TopBarOverlayPortal>
        <BookSelectionAppBar
          selectedBookIds={selectedBookIds}
          bookCount={books.length}
          onClose={clearSelection}
          onSelectAll={selectAll}
        />
      </TopBarOverlayPortal>
      <Toolbar
        onFilterClick={function openFiltersDrawer() {
          setIsFiltersDrawerOpened(true)
        }}
        onSortClick={function openSortingDialog() {
          setIsSortingDialogOpened(true)
        }}
        onClearFilterClick={resetFilters}
        numberOfFiltersApplied={numberOfFiltersApplied}
      />
      <Stack
        sx={{
          flex: 1,
        }}
      >
        {books.length === 0 && (
          <Stack
            sx={{
              flex: 1,
            }}
          >
            {listHeader}
            <EmptyList
              image={{ src: EmptyLibraryAsset, alt: t`Empty library` }}
              description={t`It looks like your library is empty for the moment. Maybe it's time to add a new book`}
            />
          </Stack>
        )}
        {books.length > 0 && (
          <BookList
            viewMode={library.viewMode}
            sorting={library.sorting}
            data={books}
            style={bookListStyle}
            renderHeader={bookListRenderHeader}
            restoreScrollId="libraryBookListRestoreScrollId"
            selected={selectedBooks}
            selectionMode={isSelectionMode}
            onSelectionStart={startSelection}
            onSelectionToggle={toggleSelection}
          />
        )}
        <SortByDialog
          value={library.sorting}
          onClose={() => setIsSortingDialogOpened(false)}
          open={isSortingDialogOpened}
          onChange={(newSort) => {
            libraryStateSignal.update((s) => ({ ...s, sorting: newSort }))
          }}
        />
        <LibraryFiltersDrawer
          open={isFiltersDrawerOpened}
          onClose={() => setIsFiltersDrawerOpened(false)}
        />
        <UploadBookDrawer
          open={isUploadBookDrawerOpened}
          onClose={(type) => {
            isUploadBookDrawerOpenedStateSignal.update(false)
            uploadBookDialogOpenedSignal.update(type)
          }}
        />
      </Stack>
    </Stack>
  )
})
