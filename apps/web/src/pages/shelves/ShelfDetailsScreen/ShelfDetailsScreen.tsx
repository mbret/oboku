import { Trans, useLingui } from "@lingui/react/macro"
import { TopBarNavigation } from "../../../navigation/TopBarNavigation"
import {
  Box,
  Button,
  Stack,
  type SxProps,
  Tab,
  Tabs,
  type Theme,
  styled,
} from "@mui/material"
import { type PathParam, useParams } from "react-router"
import {
  BookListWithControls,
  BookSelectionAppBar,
  bookSelectionOverlay,
} from "../../../books/lists"
import { useSignalValue } from "reactjrx"
import { shelfActionsDrawerOverlay } from "../../../shelves/ShelfActionsDrawer/ShelfActionsDrawer"
import { useShelf } from "../../../shelves/useShelf"
import { useShelfBookIds } from "../../../shelves/useShelfBookIds"
import { useEffect, useState } from "react"
import { useBooks } from "../../../books/states"
import { sortBooksBy } from "../../../books/helpers"
import { Logger } from "../../../debug/logger.shared"
import { useShelfComputedMetadata } from "../../../shelves/useShelfComputedMetadata"
import { useConfig } from "../../../config/useConfig"
import { Header } from "./Header"
import { EmptyList } from "../../../common/lists/EmptyList"
import EmptyLibraryAsset from "../../../assets/empty-library.svg"
import { MetadataFetchPolicyPane } from "../../../metadata/MetadataFetchPolicyPane"
import { useResolvedMetadataFetchEnabled } from "../../../metadata/useResolvedMetadataFetchEnabled"
import { useShelfIncrementalModify } from "../../../shelves/useShelfIncrementalModify"
import type { ROUTES } from "../../../navigation/routes"
import { useHistorySelection } from "../../../common/selection"
import { shelfDetailsScreenListControlsStateSignal } from "./states"
import {
  ShelfFiltersDrawer,
  shelfFiltersDrawerOverlay,
} from "./ShelfFiltersDrawer"
import { useMatchesDownloadState } from "../../../download/useMatchesDownloadState"
import {
  useGoBackWhenRemoved,
  useHistoryOverlay,
} from "../../../navigation/historyOverlays"

type ShelfDetailsTab = "books" | "details"

/**
 * The whole screen is a single scroller. Top bar + Header + Tabs + tab
 * content all share this scroll context; the books list virtualizes against
 * it via `customScrollParent`.
 */
const ScrollContainer = styled(Stack)({
  flex: 1,
  minHeight: 0,
  overflowY: "auto",
  overflowX: "hidden",
})

/**
 * Local positioning frame for the absolute top bar. Sits inside the
 * scroller so the bar is part of the scroll content (scrolls with the page)
 * while still overlaying the cover hero. `Header`'s built-in `headerPt`
 * already reserves room below the bar — no extra offset needed.
 */
const ScrollFrameBox = styled(Box)({
  position: "relative",
})

const AbsoluteTopBarNavigation = styled(TopBarNavigation)({
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  zIndex: 1,
})

/**
 * Takes no height, so the content does not move when the selection app bar
 * appears.
 */
const StickyOverlayBox = styled(Box)(function styleStickyOverlayBox({ theme }) {
  return {
    position: "sticky",
    top: 0,
    height: 0,
    zIndex: theme.zIndex.appBar,
  }
})

const scrollPaddingBelowSelectionAppBar = {
  scrollPaddingTop: function tallestToolbarHeight(theme: Theme) {
    return theme.spacing(8)
  },
} satisfies SxProps<Theme>

const bookListStyle = { width: "100%" }

const EMPTY_BOOK_IDS: string[] = []

export const ShelfDetailsScreen = () => {
  const { t } = useLingui()
  const { id } = useParams<PathParam<typeof ROUTES.SHELF_DETAILS>>()
  const { viewMode, sorting, downloadState } = useSignalValue(
    shelfDetailsScreenListControlsStateSignal,
  )
  const matchesDownloadState = useMatchesDownloadState(downloadState)
  const { data: config } = useConfig()
  const { data: shelf } = useShelf({
    id,
  })
  useGoBackWhenRemoved(id, shelf)
  const { data: shelfBookIds } = useShelfBookIds(id)
  const { data: sortedBookIds } = useBooks({
    select: function selectVisibleShelfBookIds(books) {
      if (!shelfBookIds || !matchesDownloadState) return undefined

      const shelfBookIdSet = new Set(shelfBookIds)
      const shelfBooks = books.filter(function isVisibleShelfBook(book) {
        return shelfBookIdSet.has(book._id) && matchesDownloadState(book._id)
      })

      return sortBooksBy(shelfBooks, sorting).map(({ _id }) => _id)
    },
  })
  const visibleBookIds = sortedBookIds ?? EMPTY_BOOK_IDS
  const {
    clearSelection,
    isSelectionMode,
    selectAll,
    selectedIds: selectedBookIds,
    selectedItems: selectedBooks,
    startSelection,
    toggleSelection,
  } = useHistorySelection(bookSelectionOverlay, sortedBookIds)

  const metadata = useShelfComputedMetadata(shelf)
  const { open: openActionDrawer } = useHistoryOverlay(
    shelfActionsDrawerOverlay,
  )
  const { open: openFiltersDrawer } = useHistoryOverlay(
    shelfFiltersDrawerOverlay,
  )
  const isFilteringBooks = downloadState !== undefined
  const numberOfFiltersApplied = isFilteringBooks ? 1 : 0
  const [tab, setTab] = useState<ShelfDetailsTab>("books")
  const [scrollerEl, setScrollerEl] = useState<HTMLDivElement | null>(null)
  const isEmptyShelf = id === config?.SHELF_EMPTY_ID

  const {
    override: metadataFetchOverride,
    isProtected: metadataFetchIsProtected,
    resolved: metadataFetchResolved,
  } = useResolvedMetadataFetchEnabled({ kind: "shelf", shelf })
  const { mutate: updateShelf } = useShelfIncrementalModify()

  useEffect(() => {
    Logger.log({
      shelf,
      metadata,
    })
  }, [shelf, metadata])

  return (
    <ScrollContainer
      ref={setScrollerEl}
      sx={isSelectionMode ? scrollPaddingBelowSelectionAppBar : undefined}
    >
      <StickyOverlayBox>
        <BookSelectionAppBar
          selectedBookIds={selectedBookIds}
          bookCount={visibleBookIds.length}
          onClose={clearSelection}
          onSelectAll={selectAll}
          shelfId={isEmptyShelf ? undefined : id}
        />
      </StickyOverlayBox>
      <ScrollFrameBox>
        {!isSelectionMode && (
          <AbsoluteTopBarNavigation
            showBack
            color="transparent"
            elevation={0}
            {...(!isEmptyShelf && {
              onMoreClick: function openShelfActionsDrawer() {
                if (id) openActionDrawer({ shelfId: id })
              },
            })}
          />
        )}
        <Header id={id} />
        {!isEmptyShelf && (
          <Tabs
            value={tab}
            onChange={function showTabWithoutSelection(
              _event,
              value: ShelfDetailsTab,
            ) {
              clearSelection()
              setTab(value)
            }}
            indicatorColor="primary"
          >
            <Tab label={t`Books`} value="books" />
            <Tab label={t`Details`} value="details" />
          </Tabs>
        )}
        {tab === "books" && (
          <BookListWithControls
            data={visibleBookIds}
            sorting={sorting}
            viewMode={viewMode}
            customScrollParent={scrollerEl ?? undefined}
            style={bookListStyle}
            selected={selectedBooks}
            selectionMode={isSelectionMode}
            onSelectionStart={startSelection}
            onSelectionToggle={toggleSelection}
            onViewModeChange={(value) => {
              shelfDetailsScreenListControlsStateSignal.update((state) => ({
                ...state,
                viewMode: value,
              }))
            }}
            onSortingChange={(value) => {
              shelfDetailsScreenListControlsStateSignal.update((state) => ({
                ...state,
                sorting: value,
              }))
            }}
            ListActionsToolbarProps={{
              numberOfFiltersApplied,
              onFilterClick: function showShelfFilters() {
                openFiltersDrawer(true)
              },
            }}
            renderEmptyList={
              isFilteringBooks ? (
                <EmptyList
                  description={t`No book on this shelf matches the filters`}
                >
                  <Button
                    onClick={function clearShelfFilters() {
                      shelfDetailsScreenListControlsStateSignal.update(
                        (state) => ({ ...state, downloadState: undefined }),
                      )
                    }}
                  >
                    <Trans>Clear filters</Trans>
                  </Button>
                </EmptyList>
              ) : (
                <EmptyList
                  image={{ src: EmptyLibraryAsset, alt: t`Empty library` }}
                  description={t`It looks like your library is empty for the moment. Maybe it's time to add a new book`}
                />
              )
            }
          />
        )}
        {tab === "details" && !isEmptyShelf && (
          <MetadataFetchPolicyPane
            override={metadataFetchOverride}
            isProtected={metadataFetchIsProtected}
            resolved={metadataFetchResolved}
            onChange={(next) => {
              if (!shelf) return
              updateShelf({
                _id: shelf._id,
                metadataFetchEnabled: next,
              })
            }}
          />
        )}
      </ScrollFrameBox>
      <ShelfFiltersDrawer />
    </ScrollContainer>
  )
}
