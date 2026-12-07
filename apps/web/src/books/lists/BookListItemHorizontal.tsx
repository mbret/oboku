import {
  CloudDoneRounded,
  CloudDownloadRounded,
  DoneRounded,
  DownloadingRounded,
  ErrorRounded,
  LoopRounded,
  MenuBookRounded,
  MoreVert,
  NoEncryptionRounded,
  ThumbDownOutlined,
} from "@mui/icons-material"
import {
  Box,
  Checkbox,
  Chip,
  IconButton,
  ListItem,
  ListItemButton,
  ListItemIcon,
  Stack,
  styled,
  Typography,
  useTheme,
  type BoxProps,
  type ListItemProps,
} from "@mui/material"
import {
  getReadingStateReachedProgress,
  ReadingStateState,
} from "@oboku/shared"
import { memo, useCallback } from "react"
import { useBookDownloadState } from "../../download/states"
import { useLink } from "../../links/states"
import { pluginsByType } from "../../integrations/plugins/configure"
import { useSelectableItemInteractions } from "../../common/selection"
import { BookCoverCard } from "../BookCoverCard"
import { getBookDescriptionExcerpt } from "../description"
import { bookActionDrawerSignal } from "../drawer/BookActionsDrawer"
import { getMetadataFromBook } from "../metadata"
import { useBook, useIsBookProtected } from "../states"
import { useDefaultListItemClickHandler } from "./useDefaultListItemClickHandler"

const StyledListItem = styled(ListItem, {
  shouldForwardProp: (prop) =>
    prop !== "selectionEnabled" && prop !== "checkboxPersistentlyVisible",
})<{
  selectionEnabled: boolean
  checkboxPersistentlyVisible: boolean
}>(({ selectionEnabled, checkboxPersistentlyVisible }) => ({
  overflow: "hidden",
  ...(selectionEnabled && {
    "& .oboku-selection-checkbox": {
      display: checkboxPersistentlyVisible ? "inline-flex" : "none",
    },
    "@media (hover: hover)": {
      "&:hover .oboku-selection-checkbox": {
        display: "inline-flex",
      },
    },
  }),
}))

const StyledListItemButton = styled(ListItemButton, {
  shouldForwardProp: (prop) => prop !== "isCompact",
})<{ isCompact: boolean }>(({ theme, isCompact }) => ({
  alignItems: isCompact ? "center" : "stretch",
  gap: theme.spacing(1),
  height: "100%",
  minHeight: 0,
  overflow: "hidden",
  ...(isCompact && {
    paddingTop: theme.spacing(1),
    paddingBottom: theme.spacing(1),
  }),
}))

const SelectionCheckbox = styled(Checkbox)(function styleSelectionCheckbox({
  theme,
}) {
  return {
    // MUI's Checkbox has no hover background when `disableRipple` is set.
    "@media (hover: hover)": {
      "&:hover": {
        backgroundColor: theme.alpha(
          theme.palette.primary.main,
          theme.palette.action.hoverOpacity,
        ),
      },
    },
  }
})

const DescriptionExcerptBox = styled(Box)(function styleDescriptionExcerptBox({
  theme,
}) {
  return {
    // The excerpt's container queries measure `lh` in this box's font.
    ...theme.typography.caption,
    flex: "1 1 0",
    minHeight: 0,
    marginTop: theme.spacing(1),
    containerType: "size",
  }
})

const DescriptionExcerptTypography = styled(Typography)({
  display: "none",
  overflow: "hidden",
  WebkitBoxOrient: "vertical",
  "@container (min-height: 1lh)": {
    display: "-webkit-box",
    WebkitLineClamp: 1,
  },
  "@container (min-height: 2lh)": {
    WebkitLineClamp: 2,
  },
})

const ReadingProgressTypography = styled(Typography)({
  // A taller line box puts the digits above the icon's center line.
  lineHeight: 1,
})

const BookMetadataStatusRoot = styled(Box)(({ theme }) => ({
  display: "flex",
  justifyContent: "space-between",
  alignItems: "flex-end",
  width: "100%",
  gap: theme.spacing(1),
}))

function BookMetadataStatus({
  bookId,
  variant,
  ...rest
}: {
  bookId: string
  variant: "default" | "compact"
} & BoxProps) {
  const { data: book } = useBook({
    id: bookId,
  })
  const { data: link } = useLink({ id: book?.links?.[0] })
  const linkPlugin = link?.type ? pluginsByType[link?.type] : undefined
  const bookDownloadState = useBookDownloadState(bookId)
  const { data: isBookProtected } = useIsBookProtected(book)
  const isCompact = variant === "compact"
  const statusIconFontSize = isCompact ? "medium" : "small"

  return (
    <BookMetadataStatusRoot {...rest}>
      <Box
        sx={{
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          gap: 1,
        }}
      >
        {linkPlugin && (
          <linkPlugin.Icon fontSize="small" sx={{ display: "block" }} />
        )}
        {isCompact &&
          (bookDownloadState?.isDownloading ? (
            <DownloadingRounded color="action" />
          ) : bookDownloadState?.isDownloaded ? (
            <CloudDoneRounded color="action" />
          ) : (
            <CloudDownloadRounded color="action" />
          ))}
        {isBookProtected && (
          <NoEncryptionRounded color="action" fontSize={statusIconFontSize} />
        )}
        {book?.isNotInterested && (
          <ThumbDownOutlined color="action" fontSize={statusIconFontSize} />
        )}
        {book?.readingStateCurrentState === ReadingStateState.Finished && (
          <DoneRounded color="action" fontSize={statusIconFontSize} />
        )}
        {book?.readingStateCurrentState === ReadingStateState.Reading && (
          <Box
            sx={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: 0.5,
            }}
          >
            <MenuBookRounded color="action" fontSize={statusIconFontSize} />
            <ReadingProgressTypography
              variant={isCompact ? "body2" : "caption"}
            >
              {Math.floor(
                (book ? getReadingStateReachedProgress(book) : 0) * 100,
              ) || 1}
              %
            </ReadingProgressTypography>
          </Box>
        )}
      </Box>
      <Box
        sx={{
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        {book?.metadataUpdateStatus === "fetching" && (
          <Chip
            size="small"
            avatar={<LoopRounded className="oboku-infinite-spin" />}
            label="metadata..."
          />
        )}
        {book?.metadataUpdateStatus !== "fetching" &&
          !!book?.lastMetadataUpdateError && (
            <Chip
              size="small"
              icon={<ErrorRounded color="primary" />}
              color="primary"
              label="metadata"
            />
          )}
      </Box>
    </BookMetadataStatusRoot>
  )
}

export const BookListItemHorizontal = memo(function BookListItemHorizontal({
  bookId,
  variant = "default",
  onItemClick,
  withDrawerActions = true,
  withDownloadStatus = true,
  selectionMode = false,
  selected = false,
  onSelectionStart,
  onSelectionToggle,
  sx,
  ...rest
}: {
  bookId: string
  variant?: "default" | "compact"
  onItemClick?: (id: string) => void
  withDrawerActions?: boolean
  withDownloadStatus?: boolean
  selectionMode?: boolean
  selected?: boolean
  onSelectionStart?: () => void
  onSelectionToggle?: () => void
} & ListItemProps) {
  const theme = useTheme()
  const { data: book } = useBook({
    id: bookId,
  })
  const onDefaultItemClick = useDefaultListItemClickHandler()
  const metadata = getMetadataFromBook(book)
  const isCompact = variant === "compact"
  const descriptionExcerpt =
    !isCompact && metadata.description
      ? getBookDescriptionExcerpt(metadata.description)
      : ""
  const isCheckboxPersistentlyVisible = selectionMode || selected

  const handleItemClick = useCallback(() => {
    if (onItemClick) {
      onItemClick(bookId)
      return
    }

    onDefaultItemClick(bookId)
  }, [bookId, onItemClick, onDefaultItemClick])

  const { itemProps, controlProps, selectionEnabled } =
    useSelectableItemInteractions({
      selectionMode,
      onSelectionStart,
      onSelectionToggle,
      onItemClick: handleItemClick,
    })

  return (
    <StyledListItem
      component="div"
      role="listitem"
      disablePadding
      selectionEnabled={selectionEnabled}
      checkboxPersistentlyVisible={isCheckboxPersistentlyVisible}
      secondaryAction={
        withDrawerActions ? (
          <IconButton
            aria-label="More actions"
            edge="end"
            size="large"
            onClick={(event) => {
              event.stopPropagation()
              book?._id &&
                bookActionDrawerSignal.update({ openedWith: book._id })
            }}
            sx={{
              alignSelf: isCompact ? "center" : "flex-end",
            }}
          >
            <MoreVert />
          </IconButton>
        ) : undefined
      }
      sx={sx}
      {...rest}
    >
      <StyledListItemButton
        isCompact={isCompact}
        dense={isCompact}
        selected={selected}
        {...itemProps}
      >
        {selectionEnabled && (
          <ListItemIcon
            className="oboku-selection-checkbox"
            sx={{
              alignSelf: "center",
              minWidth: "auto",
            }}
          >
            <SelectionCheckbox
              checked={selected}
              color="primary"
              disableRipple
              edge="start"
              tabIndex={-1}
              {...controlProps}
              slotProps={{
                input: {
                  "aria-label": selected
                    ? "Unselect this book"
                    : "Select this book",
                },
              }}
            />
          </ListItemIcon>
        )}
        {!isCompact && (
          <Box
            sx={{
              display: "flex",
              flex: "none",
              alignSelf: "stretch",
              mr: 1,
              overflow: "hidden",
              aspectRatio: theme.custom.coverAverageRatio,
            }}
          >
            <BookCoverCard
              bookId={bookId}
              withBadges={false}
              withDownloadStatus={withDownloadStatus}
            />
          </Box>
        )}
        <Stack
          sx={{
            flex: 1,
            minHeight: 0,
            overflow: "hidden",
            gap: isCompact ? 0.5 : 0,
          }}
        >
          <Typography
            noWrap
            variant={isCompact ? "body2" : "body1"}
            sx={{
              display: "block",
            }}
          >
            {metadata?.title || "Unknown"}
          </Typography>
          {!isCompact && (
            <Typography noWrap color="textSecondary" variant="body2">
              {(metadata?.authors ?? [])[0] || "Unknown"}
            </Typography>
          )}
          {descriptionExcerpt && (
            <DescriptionExcerptBox>
              <DescriptionExcerptTypography
                color="textSecondary"
                variant="caption"
              >
                {descriptionExcerpt}
              </DescriptionExcerptTypography>
            </DescriptionExcerptBox>
          )}
          <BookMetadataStatus
            bookId={bookId}
            variant={variant}
            sx={{ mt: "auto" }}
          />
        </Stack>
      </StyledListItemButton>
    </StyledListItem>
  )
})
