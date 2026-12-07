import { TopBarNavigation } from "../../../navigation/TopBarNavigation"
import { Box, Stack, Tab, Tabs, styled } from "@mui/material"
import { type PathParam, useNavigate, useParams } from "react-router"
import { BookListWithControls } from "../../../books/lists"
import { signal, useSignalValue } from "reactjrx"
import type {
  ListActionSorting,
  ListActionViewMode,
} from "../../../common/lists/ListActionsToolbar"
import { useShelfActionsDrawer } from "../../../shelves/ShelfActionsDrawer/useShelfActionsDrawer"
import { useShelf } from "../../../shelves/useShelf"
import { useCallback, useEffect, useState } from "react"
import { useBooks } from "../../../books/states"
import { sortBooksBy } from "../../../books/helpers"
import type { BookQueryResult } from "../../../books/states"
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

const bookListStyle = { width: "100%" }

const EMPTY_BOOK_IDS: string[] = []

export const shelfDetailsScreenListControlsStateSignal = signal<{
  viewMode?: ListActionViewMode
  sorting?: ListActionSorting
}>({
  // Stored under this key: a new key drops the view mode and sorting that each user saved.
  key: "collectionDetailsScreenListControlsStateSignal",
  default: {
    viewMode: "grid",
    sorting: "alpha",
  },
})

export const ShelfDetailsScreen = () => {
  const navigate = useNavigate()
  const { id } = useParams<PathParam<typeof ROUTES.SHELF_DETAILS>>()
  const { viewMode, sorting } = useSignalValue(
    shelfDetailsScreenListControlsStateSignal,
  )
  const { data: config } = useConfig()
  const { data: shelf } = useShelf({
    id,
  })
  const selectSortedIds = useCallback(
    (books: BookQueryResult[]) =>
      sortBooksBy(books, sorting).map(({ _id }) => _id),
    [sorting],
  )
  const { data: visibleBookIds = EMPTY_BOOK_IDS } = useBooks({
    ids: shelf?.books ?? [],
    select: selectSortedIds,
  })

  const metadata = useShelfComputedMetadata(shelf)
  const { open: openActionDrawer } = useShelfActionsDrawer(id, (changes) => {
    if (changes === `delete`) {
      navigate(-1)
    }
  })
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
    <ScrollContainer ref={setScrollerEl}>
      <ScrollFrameBox>
        <AbsoluteTopBarNavigation
          showBack
          color="transparent"
          elevation={0}
          {...(!isEmptyShelf && {
            onMoreClick: openActionDrawer,
          })}
        />
        <Header id={id} />
        {!isEmptyShelf && (
          <Tabs
            value={tab}
            onChange={(_e, value: ShelfDetailsTab) => setTab(value)}
            indicatorColor="primary"
          >
            <Tab label="Books" value="books" />
            <Tab label="Details" value="details" />
          </Tabs>
        )}
        {tab === "books" && (
          <BookListWithControls
            data={visibleBookIds}
            sorting={sorting}
            viewMode={viewMode}
            customScrollParent={scrollerEl ?? undefined}
            style={bookListStyle}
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
            renderEmptyList={
              <EmptyList
                image={{ src: EmptyLibraryAsset, alt: "Empty library" }}
                description="It looks like your library is empty for the moment. Maybe it's time to add a new book"
              />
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
    </ScrollContainer>
  )
}
