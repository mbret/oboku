import {
  Drawer,
  Divider,
  List,
  ListItemIcon,
  ListItemText,
  ListItemButton,
} from "@mui/material"
import { memo, useEffect, useState } from "react"
import {
  Edit,
  DeleteForeverRounded,
  LibraryAddRounded,
  ThumbDownOutlined,
  ThumbUpOutlined,
  SyncRounded,
  CheckRounded,
} from "@mui/icons-material"
import { generatePath } from "react-router"
import {
  renameShelfDialogOverlay,
  shelfActionsDrawerOverlay,
} from "./useShelfActionsDrawer"
import { RenameShelfDialog } from "./RenameShelfDialog"
import {
  useHistoryOverlay,
  useLeaveScreen,
} from "../../navigation/historyOverlays"
import { ROUTES } from "../../navigation/routes"
import { useRefreshShelfMetadata } from "../useRefreshShelfMetadata"
import { useIsShelfMetadataRefreshing } from "../useIsShelfMetadataRefreshing"
import { useRemoveShelf } from "../useRemoveShelf"
import { useUpdateShelfBooks } from "../useUpdateShelfBooks"
import { useShelf } from "../useShelf"
import { useConfig } from "../../config/useConfig"
import { useShelfReadingProgress } from "../useShelfReadingProgress"
import { useMarkBooksAsFinished } from "../../books/useMarkBookAs"
import { useResolvedMetadataFetchEnabled } from "../../metadata/useResolvedMetadataFetchEnabled"
import { useIsShelfCoveredByLibrarySync } from "../useIsShelfCoveredByLibrarySync"

export const ShelfActionsDrawer = memo(function ShelfActionsDrawer() {
  const {
    value,
    isOpen,
    close: closeDrawer,
  } = useHistoryOverlay(shelfActionsDrawerOverlay)
  const { isOpen: isRenameDialogOpen, open: openRenameDialog } =
    useHistoryOverlay(renameShelfDialogOverlay)
  const { leaveScreen } = useLeaveScreen()
  const [lastOpenedShelfId, setLastOpenedShelfId] = useState<string>()
  const openedShelfId = value?.shelfId

  if (openedShelfId && openedShelfId !== lastOpenedShelfId) {
    setLastOpenedShelfId(openedShelfId)
  }

  // The drawer keeps the last shelf's actions while it slides out.
  const shelfId = openedShelfId ?? lastOpenedShelfId
  const { mutate: removeShelf } = useRemoveShelf()
  const { mutate: refreshShelfMetadata } = useRefreshShelfMetadata()
  const { mutate: updateShelfBooks } = useUpdateShelfBooks()
  const { mutate: markBooksAsFinished } = useMarkBooksAsFinished()
  const { data: config } = useConfig()
  const { data: shelf } = useShelf({ id: shelfId })
  const shelfReadingProgress = useShelfReadingProgress({
    id: shelfId,
  })
  const isShelfFinished =
    shelfReadingProgress !== undefined ? shelfReadingProgress >= 1 : undefined
  const { resolved: metadataFetchResolved } = useResolvedMetadataFetchEnabled({
    kind: "shelf",
    shelf,
  })
  const metadataFetchDisabled = metadataFetchResolved === false

  const isShelfRemoved = isOpen && shelf === null

  useEffect(
    function closeWhenShelfIsRemoved() {
      if (isShelfRemoved) closeDrawer()
    },
    [isShelfRemoved, closeDrawer],
  )

  const isRefreshingMetadata = useIsShelfMetadataRefreshing(shelf)

  const { data: isShelfCoveredByLibrarySync } =
    useIsShelfCoveredByLibrarySync(shelf)

  return (
    <>
      <Drawer
        anchor="bottom"
        open={isOpen && !isRenameDialogOpen}
        onClose={closeDrawer}
      >
        <List>
          <ListItemButton
            onClick={() => {
              if (shelfId) openRenameDialog({ shelfId })
            }}
          >
            <ListItemIcon>
              <Edit />
            </ListItemIcon>
            <ListItemText primary="Rename" />
          </ListItemButton>

          {shelf && shelf._id !== config?.SHELF_EMPTY_ID && (
            <ListItemButton
              onClick={() => {
                leaveScreen(
                  generatePath(ROUTES.SHELF_BOOKS, {
                    id: shelfId ?? `-1`,
                  }),
                )
              }}
            >
              <ListItemIcon>
                <LibraryAddRounded />
              </ListItemIcon>
              <ListItemText primary="Manage books" />
            </ListItemButton>
          )}
          {shelf && shelf._id !== config?.SHELF_EMPTY_ID && (
            <ListItemButton
              onClick={() => {
                refreshShelfMetadata(shelfId ?? ``)
              }}
              disabled={isRefreshingMetadata || metadataFetchDisabled}
            >
              <ListItemIcon>
                <SyncRounded />
              </ListItemIcon>
              <ListItemText
                primary={
                  isRefreshingMetadata
                    ? "Refreshing metadata..."
                    : "Refresh metadata"
                }
                secondary={
                  metadataFetchDisabled
                    ? "Disabled by metadata fetching policy"
                    : undefined
                }
              />
            </ListItemButton>
          )}
        </List>
        <Divider />
        <List>
          {isShelfFinished !== undefined && !isShelfFinished && (
            <ListItemButton
              onClick={() => {
                closeDrawer()
                markBooksAsFinished({
                  bookIds: shelf?.books ?? [],
                })
              }}
            >
              <ListItemIcon>
                <CheckRounded />
              </ListItemIcon>
              <ListItemText primary="Mark all books as finished" />
            </ListItemButton>
          )}
          <ListItemButton
            onClick={() => {
              closeDrawer()
              updateShelfBooks({
                id: shelfId ?? ``,
                updateObj: {
                  $set: {
                    isNotInterested: true,
                  },
                },
              })
            }}
          >
            <ListItemIcon>
              <ThumbDownOutlined />
            </ListItemIcon>
            <ListItemText primary="Mark all books as not interested" />
          </ListItemButton>
          <ListItemButton
            onClick={() => {
              closeDrawer()
              updateShelfBooks({
                id: shelfId ?? ``,
                updateObj: {
                  $set: {
                    isNotInterested: false,
                  },
                },
              })
            }}
          >
            <ListItemIcon>
              <ThumbUpOutlined />
            </ListItemIcon>
            <ListItemText primary="Mark all books as interested" />
          </ListItemButton>
        </List>
        <Divider />
        <List>
          <ListItemButton
            onClick={() => {
              if (shelfId) removeShelf({ _id: shelfId })
            }}
            disabled={!shelf}
          >
            <ListItemIcon>
              <DeleteForeverRounded />
            </ListItemIcon>
            <ListItemText
              primary="Remove"
              secondary={
                isShelfCoveredByLibrarySync
                  ? "A library sync adds it back, without your changes, if its source still has it"
                  : undefined
              }
            />
          </ListItemButton>
        </List>
      </Drawer>
      <RenameShelfDialog />
    </>
  )
})
