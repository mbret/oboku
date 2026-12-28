import { memo } from "react"
import { useLingui } from "@lingui/react/macro"
import List from "@mui/material/List"
import ListItemText from "@mui/material/ListItemText"
import {
  SyncRounded,
  DeleteForeverRounded,
  CollectionsRounded,
  NoSimRounded,
  LocalOfferRounded,
  ThumbUpOutlined,
  ThumbDownOutlined,
  VisibilityOffRounded,
} from "@mui/icons-material"
import { generatePath, useNavigate } from "react-router"
import { z } from "zod"
import { useRemoveDownloadFile } from "../../download/useRemoveDownloadFile"
import {
  Drawer,
  Divider,
  ListItemIcon,
  Typography,
  ListItemButton,
  useTheme,
} from "@mui/material"
import { useBook, useIsBookLocal } from "../states"
import { Cover } from "../Cover"
import { ReadingStateState } from "@oboku/shared"
import {
  defineHistoryOverlay,
  useCloseWhenRemoved,
  useHistoryOverlay,
} from "../../navigation/historyOverlays"
import { useBookDownloadState } from "../../download/states"
import { useRemoveHandler } from "../useRemoveHandler"
import { getMetadataFromBook } from "../metadata"
import { useRefreshBookMetadata } from "../useRefreshBookMetadata"
import { useIncrementalBookPatch } from "../useIncrementalBookPatch"
import { useLink } from "../../links/states"
import { ROUTES } from "../../navigation/routes"
import { getReaderIncognitoRoute } from "../../reader/mode"
import { useMarkBooksAsFinished, useMarkBooksAsUnread } from "../useMarkBookAs"
import { MarkAsReadIcon, UnreadIcon } from "../../common/icon"
import { useResolvedMetadataFetchEnabled } from "../../metadata/useResolvedMetadataFetchEnabled"
import { useConfig } from "../../config/useConfig"
import { SendBookToKindleListItemButton } from "../../integrations/kindle/SendBookToKindleListItemButton"

const bookActionSchema = z.enum(["removeDownload", "goToDetails"])

export const bookActionsDrawerOverlay = defineHistoryOverlay(
  "book-actions",
  z.object({
    bookId: z.string(),
    actions: z.array(bookActionSchema).optional(),
    actionsBlackList: z.array(bookActionSchema).optional(),
  }),
)

export const BookActionsDrawer = memo(function BookActionsDrawer() {
  // React Compiler cannot lower this function yet, so it bails out here.
  // TODO: re-check on a newer React Compiler; drop this opt-out once it compiles.
  "use no memo"

  const { t } = useLingui()
  const {
    value,
    isOpen: opened,
    close: handleClose,
  } = useHistoryOverlay(bookActionsDrawerOverlay)
  const navigate = useNavigate()
  const bookId = value?.bookId
  const actions = value?.actions
  const actionsBlackList = value?.actionsBlackList
  const { data: book } = useBook({ id: bookId })
  const { data: link } = useLink({ id: book?.links[0] })
  const downloadState = useBookDownloadState(bookId || "-1")
  const { data: isLocal } = useIsBookLocal({ id: bookId })
  const { mutate: removeDownloadFile } = useRemoveDownloadFile()
  const refreshBookMetadata = useRefreshBookMetadata()
  const { mutate: incrementalBookPatch } = useIncrementalBookPatch()
  const { mutate: markBooksAsUnread } = useMarkBooksAsUnread()
  const { mutate: markBooksAsFinished } = useMarkBooksAsFinished()
  const theme = useTheme()
  const { resolved: metadataFetchResolved } = useResolvedMetadataFetchEnabled({
    kind: "book",
    book,
  })
  const metadataFetchDisabled = metadataFetchResolved === false
  const { data: config } = useConfig()

  const { mutate: onRemovePress } = useRemoveHandler()

  useCloseWhenRemoved(bookActionsDrawerOverlay, book)

  const metadata = getMetadataFromBook(book)

  return (
    <Drawer anchor="bottom" open={opened} onClose={handleClose}>
      {book && (
        <>
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              marginLeft: theme.spacing(2),
              marginRight: theme.spacing(2),
              marginTop: theme.spacing(2),
              height: 60,
              [theme.breakpoints.up("sm")]: {
                height: 100,
              },
              [theme.breakpoints.up("md")]: {
                height: 130,
              },
            }}
          >
            <div
              style={{
                width: 60 * theme.custom.coverAverageRatio,
                [theme.breakpoints.up("sm")]: {
                  width: 100 * theme.custom.coverAverageRatio,
                },
                [theme.breakpoints.up("md")]: {
                  width: 130 * theme.custom.coverAverageRatio,
                },
                height: "100%",
                flexShrink: 0,
              }}
            >
              <Cover bookId={book._id} decorative />
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                marginLeft: 10,
                overflow: "hidden",
              }}
            >
              <Typography variant="body1" noWrap>
                {metadata.title}
              </Typography>
              <Typography variant="caption" noWrap>
                {(metadata.authors ?? [])[0]}
              </Typography>
            </div>
          </div>
          <List>
            {(actions?.includes("goToDetails") ||
              (!actions && !actionsBlackList?.includes("goToDetails"))) && (
              <ListItemButton
                onClick={() => {
                  navigate(generatePath(ROUTES.BOOK_DETAILS, { id: book._id }))
                }}
              >
                <ListItemText primary={t`Go to details`} />
              </ListItemButton>
            )}
            {!actions && downloadState?.downloadState === "downloaded" && (
              <ListItemButton
                onClick={function openIncognito() {
                  navigate(getReaderIncognitoRoute(book._id))
                }}
              >
                <ListItemIcon>
                  <VisibilityOffRounded />
                </ListItemIcon>
                <ListItemText
                  primary={t`Open incognito`}
                  secondary={t`Does not save your progress`}
                />
              </ListItemButton>
            )}
            {!actions &&
              book.readingStateCurrentState !==
                ReadingStateState.NotStarted && (
                <ListItemButton
                  onClick={() => {
                    handleClose()
                    markBooksAsUnread({ bookIds: [book._id] })
                  }}
                >
                  <ListItemIcon>
                    <UnreadIcon />
                  </ListItemIcon>
                  <ListItemText primary={t`Mark as unread`} />
                </ListItemButton>
              )}
            {!actions &&
              book.readingStateCurrentState !== ReadingStateState.Finished && (
                <ListItemButton
                  onClick={() => {
                    handleClose()
                    markBooksAsFinished({ bookIds: [book._id] })
                  }}
                >
                  <ListItemIcon>
                    <MarkAsReadIcon />
                  </ListItemIcon>
                  <ListItemText primary={t`Mark as finished`} />
                </ListItemButton>
              )}
            {!actions && (
              <ListItemButton
                onClick={() => {
                  handleClose()
                  incrementalBookPatch({
                    doc: book._id,
                    patch: {
                      isNotInterested: !book.isNotInterested,
                    },
                  })
                }}
              >
                <ListItemIcon>
                  {book.isNotInterested ? (
                    <ThumbUpOutlined />
                  ) : (
                    <ThumbDownOutlined />
                  )}
                </ListItemIcon>
                <ListItemText
                  primary={
                    book.isNotInterested
                      ? t`Interested in this book`
                      : t`Not interested in this book`
                  }
                />
              </ListItemButton>
            )}
            {!actions && (
              <ListItemButton
                onClick={() => {
                  navigate(generatePath(ROUTES.BOOK_SHELVES, { id: book._id }))
                }}
              >
                <ListItemIcon>
                  <CollectionsRounded />
                </ListItemIcon>
                <ListItemText primary={t`Manage shelves`} />
              </ListItemButton>
            )}
            {!actions && (
              <ListItemButton
                onClick={() => {
                  navigate(generatePath(ROUTES.BOOK_TAGS, { id: book._id }))
                }}
              >
                <ListItemIcon>
                  <LocalOfferRounded />
                </ListItemIcon>
                <ListItemText primary={t`Manage tags`} />
              </ListItemButton>
            )}
            <ListItemButton
              onClick={() => {
                handleClose()
                refreshBookMetadata(book._id)
              }}
              disabled={!link || metadataFetchDisabled}
            >
              <ListItemIcon>
                <SyncRounded />
              </ListItemIcon>
              <ListItemText
                primary={t`Refresh metadata`}
                secondary={
                  metadataFetchDisabled
                    ? t`Disabled by metadata fetching policy`
                    : undefined
                }
              />
            </ListItemButton>
            {!actions && config?.FEATURE_SEND_TO_KINDLE_ENABLED && (
              <SendBookToKindleListItemButton
                bookId={book._id}
                linkType={link?.type}
                onClose={handleClose}
              />
            )}
            {(actions?.includes("removeDownload") || !actions) &&
              downloadState?.downloadState === "downloaded" &&
              !isLocal && (
                <ListItemButton
                  onClick={() => {
                    handleClose()
                    bookId && removeDownloadFile({ bookId })
                  }}
                >
                  <ListItemIcon>
                    <NoSimRounded />
                  </ListItemIcon>
                  <ListItemText primary={t`Remove the book download`} />
                </ListItemButton>
              )}
            {/* {(actions?.includes('removeDownload') || !actions) && (book.downloadState === 'downloaded' && book.isLocal) && (
              <ListItem button
                onClick={() => {
                  handleClose()
                  bookId && removeBook({ id: bookId })
                }}
              >
                <ListItemIcon>
                  <DeleteForeverRounded />
                </ListItemIcon>
                <ListItemText
                  primary="Remove the book"
                  secondary="This book is local, removing its content will remove it from your library as well"
                />
              </ListItem>
            )} */}
          </List>
          {!actions && (
            <>
              <Divider />
              <List>
                <ListItemButton
                  onClick={() => bookId && onRemovePress({ bookIds: [bookId] })}
                >
                  <ListItemIcon>
                    <DeleteForeverRounded />
                  </ListItemIcon>
                  <ListItemText primary={t`Remove from library`} />
                </ListItemButton>
              </List>
            </>
          )}
        </>
      )}
    </Drawer>
  )
})
