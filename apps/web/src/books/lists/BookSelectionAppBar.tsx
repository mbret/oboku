import { DeleteRounded } from "@mui/icons-material"
import { IconButton } from "@mui/material"
import { SelectionAppBar } from "../../common/selection"
import { MarkAsReadsIcon, UnreadIcon } from "../../common/icon"
import { useMarkBooksAsFinished, useMarkBooksAsUnread } from "../useMarkBookAs"
import { useRemoveHandler } from "../useRemoveHandler"

export function BookSelectionAppBar({
  selectedBookIds,
  onClose,
}: {
  selectedBookIds: string[]
  onClose: () => void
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
      isActionPending={isActionPending}
      onClose={onClose}
      actions={
        <>
          <IconButton
            onClick={function markSelectedBooksAsUnread() {
              markBooksAsUnread({ bookIds: selectedBookIds })
            }}
            color="primary"
            disabled={isActionPending}
            aria-label="Mark selected books as unread"
          >
            <UnreadIcon />
          </IconButton>
          <IconButton
            onClick={function markSelectedBooksAsFinished() {
              markBooksAsFinished({ bookIds: selectedBookIds })
            }}
            color="primary"
            disabled={isActionPending}
            aria-label="Mark selected books as read"
          >
            <MarkAsReadsIcon />
          </IconButton>
          <IconButton
            onClick={function removeSelectedBooks() {
              removeBooks({ bookIds: selectedBookIds })
            }}
            color="primary"
            disabled={isActionPending}
            aria-label="Delete selected books"
          >
            <DeleteRounded />
          </IconButton>
        </>
      }
    />
  )
}
