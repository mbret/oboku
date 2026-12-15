import { DeleteRounded } from "@mui/icons-material"
import { IconButton, Tooltip } from "@mui/material"
import { SelectionAppBar } from "../../common/selection"
import { MarkAsReadsIcon, UnreadIcon } from "../../common/icon"
import { useMarkBooksAsFinished, useMarkBooksAsUnread } from "../useMarkBookAs"
import { useRemoveHandler } from "../useRemoveHandler"

export function BookSelectionAppBar({
  selectedBookIds,
  bookCount,
  onClose,
  onSelectAll,
}: {
  selectedBookIds: string[]
  bookCount: number
  onClose: () => void
  onSelectAll: () => void
}) {
  const {
    mutate: markBooksAsFinished,
    isPending: isMarkBooksAsFinishedPending,
  } = useMarkBooksAsFinished({
    onSuccess: onClose,
  })
  const { mutate: markBooksAsUnread, isPending: isMarkBooksAsUnreadPending } =
    useMarkBooksAsUnread({
      onSuccess: onClose,
    })
  const { mutate: removeBooks, isPending: isRemoveBooksPending } =
    useRemoveHandler({
      onSuccess: onClose,
    })
  const isActionPending =
    isMarkBooksAsFinishedPending ||
    isMarkBooksAsUnreadPending ||
    isRemoveBooksPending

  return (
    <SelectionAppBar
      open={selectedBookIds.length > 0}
      selectionCount={selectedBookIds.length}
      totalCount={bookCount}
      isActionPending={isActionPending}
      onClose={onClose}
      onSelectAll={onSelectAll}
      actions={
        <>
          <Tooltip title="Mark as unread">
            <span>
              <IconButton
                aria-label="Mark as unread"
                onClick={function markSelectedBooksAsUnread() {
                  markBooksAsUnread({ bookIds: selectedBookIds })
                }}
                color="primary"
                disabled={isActionPending}
              >
                <UnreadIcon />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Mark as read">
            <span>
              <IconButton
                aria-label="Mark as read"
                onClick={function markSelectedBooksAsFinished() {
                  markBooksAsFinished({ bookIds: selectedBookIds })
                }}
                color="primary"
                disabled={isActionPending}
              >
                <MarkAsReadsIcon />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Delete">
            <span>
              <IconButton
                aria-label="Delete"
                onClick={function removeSelectedBooks() {
                  removeBooks({ bookIds: selectedBookIds })
                }}
                color="primary"
                disabled={isActionPending}
              >
                <DeleteRounded />
              </IconButton>
            </span>
          </Tooltip>
        </>
      }
    />
  )
}
