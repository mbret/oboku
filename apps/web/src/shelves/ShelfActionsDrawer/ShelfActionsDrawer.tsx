import {
  Drawer,
  Divider,
  List,
  ListItemIcon,
  ListItemText,
  ListItemButton,
} from "@mui/material"
import { memo, useState } from "react"
import {
  Edit,
  DeleteForeverRounded,
  LibraryAddRounded,
  ThumbDownOutlined,
  ThumbUpOutlined,
  SyncRounded,
  CheckRounded,
} from "@mui/icons-material"
import { useSignalValue } from "reactjrx"
import { generatePath, useNavigate } from "react-router"
import {
  shelfActionDrawerChangesState,
  shelfActionDrawerState,
} from "./useShelfActionsDrawer"
import { RenameShelfDialog } from "./RenameShelfDialog"
import { useDismissibleOverlay } from "../../navigation/modalHistory"
import { ROUTES } from "../../navigation/routes"
import { useRefreshShelfMetadata } from "../useRefreshShelfMetadata"
import { useIsShelfMetadataRefreshing } from "../useIsShelfMetadataRefreshing"
import { useRemoveShelfHandler } from "../useRemoveShelfHandler"
import { useUpdateShelfBooks } from "../useUpdateShelfBooks"
import { useShelf } from "../useShelf"
import { useConfig } from "../../config/useConfig"
import { useShelfReadingProgress } from "../useShelfReadingProgress"
import { useMarkBooksAsFinished } from "../../books/useMarkBookAs"
import { useResolvedMetadataFetchEnabled } from "../../metadata/useResolvedMetadataFetchEnabled"

export const ShelfActionsDrawer = memo(function ShelfActionsDrawer() {
  const { openedWith, lastId: shelfId } = useSignalValue(shelfActionDrawerState)
  const [isEditShelfDialogOpenedWithId, setIsEditShelfDialogOpenedWithId] =
    useState<string | undefined>(undefined)
  const navigate = useNavigate()
  const { mutate: refreshShelfMetadata } = useRefreshShelfMetadata()
  const subActionOpened = !!isEditShelfDialogOpenedWithId
  const { mutate: updateShelfBooks } = useUpdateShelfBooks()
  const { mutate: markBooksAsFinished } = useMarkBooksAsFinished()
  const { close: closeModalWithNavigation } = useDismissibleOverlay({
    open: !!openedWith,
    onClose: () => {
      shelfActionDrawerState.update({
        openedWith: undefined,
        lastId: shelfId,
      })

      setIsEditShelfDialogOpenedWithId(undefined)
    },
  })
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

  const { mutate: removeShelf } = useRemoveShelfHandler({
    onSuccess: function closeDrawerOnShelfRemoved(removedShelfId) {
      closeModalWithNavigation(function notifyShelfRemoved() {
        shelfActionDrawerChangesState.update([removedShelfId, `delete`])
      })
    },
  })

  const isRefreshingMetadata = useIsShelfMetadataRefreshing(shelf)

  return (
    <>
      <Drawer
        anchor="bottom"
        open={!!openedWith && !subActionOpened}
        onClose={() => closeModalWithNavigation()}
      >
        <List>
          <ListItemButton
            onClick={() => {
              setIsEditShelfDialogOpenedWithId(shelfId)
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
                closeModalWithNavigation(() => {
                  navigate(
                    generatePath(ROUTES.SHELF_BOOKS, {
                      id: shelfId ?? `-1`,
                    }),
                  )
                })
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
                closeModalWithNavigation()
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
              closeModalWithNavigation()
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
              closeModalWithNavigation()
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
            onClick={function confirmShelfRemoval() {
              if (shelfId) removeShelf({ _id: shelfId })
            }}
            disabled={!shelf}
          >
            <ListItemIcon>
              <DeleteForeverRounded />
            </ListItemIcon>
            <ListItemText primary="Remove" />
          </ListItemButton>
        </List>
      </Drawer>
      <RenameShelfDialog
        openWith={isEditShelfDialogOpenedWithId}
        onClose={() => {
          setIsEditShelfDialogOpenedWithId(undefined)
        }}
      />
    </>
  )
})
