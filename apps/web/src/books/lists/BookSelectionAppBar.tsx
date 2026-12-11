import { DeleteRounded, PlaylistRemoveRounded } from "@mui/icons-material"
import { IconButton, Tooltip } from "@mui/material"
import { useMutation } from "@tanstack/react-query"
import { SelectionAppBar } from "../../common/selection"
import { MarkAsReadsIcon, UnreadIcon } from "../../common/icon"
import { useMarkBooksAsFinished, useMarkBooksAsUnread } from "../useMarkBookAs"
import { useRemoveHandler } from "../useRemoveHandler"
import { useRemoveShelfFromBook } from "../helpers"

const withoutGlobalErrorToast = { meta: { suppressGlobalErrorToast: true } }

export function BookSelectionAppBar({
  selectedBookIds,
  bookCount,
  onClose,
  onSelectAll,
  shelfId,
}: {
  selectedBookIds: string[]
  bookCount: number
  onClose: () => void
  onSelectAll: () => void
  /** Adds an action that takes the selected books off this shelf. */
  shelfId?: string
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
  const { mutateAsync: removeShelfFromBook } = useRemoveShelfFromBook(
    withoutGlobalErrorToast,
  )
  const {
    mutate: removeBooksFromShelf,
    isPending: isRemoveBooksFromShelfPending,
  } = useMutation({
    mutationFn: function removeEachBookFromShelf({
      bookIds,
      fromShelfId,
    }: {
      bookIds: string[]
      fromShelfId: string
    }) {
      return Promise.all(
        bookIds.map((bookId) =>
          removeShelfFromBook({ _id: bookId, shelfId: fromShelfId }),
        ),
      )
    },
    onSuccess: onClose,
  })
  const isActionPending =
    isMarkBooksAsFinishedPending ||
    isMarkBooksAsUnreadPending ||
    isRemoveBooksPending ||
    isRemoveBooksFromShelfPending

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
          {shelfId && (
            <Tooltip title="Remove from shelf">
              <span>
                <IconButton
                  aria-label="Remove from shelf"
                  onClick={function removeSelectedBooksFromShelf() {
                    removeBooksFromShelf({
                      bookIds: selectedBookIds,
                      fromShelfId: shelfId,
                    })
                  }}
                  color="primary"
                  disabled={isActionPending}
                >
                  <PlaylistRemoveRounded />
                </IconButton>
              </span>
            </Tooltip>
          )}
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
