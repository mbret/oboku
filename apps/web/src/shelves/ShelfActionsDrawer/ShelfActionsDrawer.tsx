import { useLingui } from "@lingui/react/macro"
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
import { generatePath, useNavigate } from "react-router"
import { z } from "zod"
import {
  RenameShelfDialog,
  renameShelfDialogOverlay,
} from "./RenameShelfDialog"
import {
  defineHistoryOverlay,
  useCloseWhenRemoved,
  useHistoryOverlay,
} from "../../navigation/historyOverlays"
import { ROUTES } from "../../navigation/routes"
import { useRefreshShelfMetadata } from "../useRefreshShelfMetadata"
import { useIsShelfMetadataRefreshing } from "../useIsShelfMetadataRefreshing"
import { useRemoveShelfHandler } from "../useRemoveShelfHandler"
import { useUpdateShelfBooks } from "../useUpdateShelfBooks"
import { useShelf } from "../useShelf"
import { useShelfBookIds } from "../useShelfBookIds"
import { useConfig } from "../../config/useConfig"
import { useShelfReadingProgress } from "../useShelfReadingProgress"
import { useMarkBooksAsFinished } from "../../books/useMarkBookAs"
import { useResolvedMetadataFetchEnabled } from "../../metadata/useResolvedMetadataFetchEnabled"

export const shelfActionsDrawerOverlay = defineHistoryOverlay(
  "shelf-actions",
  z.object({ shelfId: z.string() }),
)

export const ShelfActionsDrawer = memo(function ShelfActionsDrawer() {
  const { t } = useLingui()
  const {
    value,
    isOpen,
    close: closeDrawer,
  } = useHistoryOverlay(shelfActionsDrawerOverlay)
  const { isOpen: isRenameDialogOpen, open: openRenameDialog } =
    useHistoryOverlay(renameShelfDialogOverlay)
  const navigate = useNavigate()
  const [shelfIdShownWhileClosing, setShelfIdShownWhileClosing] =
    useState<string>()
  const openedShelfId = value?.shelfId

  if (openedShelfId && openedShelfId !== shelfIdShownWhileClosing) {
    setShelfIdShownWhileClosing(openedShelfId)
  }

  const shelfId = openedShelfId ?? shelfIdShownWhileClosing
  const { mutate: removeShelf } = useRemoveShelfHandler()
  const { mutate: refreshShelfMetadata } = useRefreshShelfMetadata()
  const { mutate: updateShelfBooks } = useUpdateShelfBooks()
  const { mutate: markBooksAsFinished } = useMarkBooksAsFinished()
  const { data: config } = useConfig()
  const { data: shelf } = useShelf({ id: shelfId })
  const { data: shelfBookIds } = useShelfBookIds(shelfId)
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

  useCloseWhenRemoved(shelfActionsDrawerOverlay, shelf)

  const isRefreshingMetadata = useIsShelfMetadataRefreshing(shelf)

  return (
    <>
      <Drawer
        anchor="bottom"
        open={isOpen && !isRenameDialogOpen}
        onClose={closeDrawer}
      >
        <List>
          <ListItemButton
            onClick={function renameShelf() {
              if (shelfId) openRenameDialog({ shelfId })
            }}
          >
            <ListItemIcon>
              <Edit />
            </ListItemIcon>
            <ListItemText primary={t`Rename`} />
          </ListItemButton>

          {shelf && shelf._id !== config?.SHELF_EMPTY_ID && (
            <ListItemButton
              onClick={function manageShelfBooks() {
                navigate(
                  generatePath(ROUTES.SHELF_BOOKS, {
                    id: shelfId ?? `-1`,
                  }),
                )
              }}
            >
              <ListItemIcon>
                <LibraryAddRounded />
              </ListItemIcon>
              <ListItemText primary={t`Manage books`} />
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
                    ? t`Refreshing metadata...`
                    : t`Refresh metadata`
                }
                secondary={
                  metadataFetchDisabled
                    ? t`Disabled by metadata fetching policy`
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
              onClick={function markShelfBooksAsFinished() {
                closeDrawer()
                markBooksAsFinished({
                  bookIds: shelfBookIds ?? [],
                })
              }}
            >
              <ListItemIcon>
                <CheckRounded />
              </ListItemIcon>
              <ListItemText primary={t`Mark all books as finished`} />
            </ListItemButton>
          )}
          <ListItemButton
            onClick={function markShelfBooksAsNotInterested() {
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
            <ListItemText primary={t`Mark all books as not interested`} />
          </ListItemButton>
          <ListItemButton
            onClick={function markShelfBooksAsInterested() {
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
            <ListItemText primary={t`Mark all books as interested`} />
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
            <ListItemText primary={t`Remove`} />
          </ListItemButton>
        </List>
      </Drawer>
      <RenameShelfDialog />
    </>
  )
})
