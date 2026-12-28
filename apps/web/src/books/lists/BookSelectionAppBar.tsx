import { DeleteRounded, PlaylistRemoveRounded } from "@mui/icons-material"
import { IconButton, Tooltip } from "@mui/material"
import { useLingui } from "@lingui/react/macro"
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
  const { t } = useLingui()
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
  const markAsUnreadLabel = t`Mark as unread`
  const markAsReadLabel = t`Mark as read`
  const removeFromShelfLabel = t`Remove from shelf`
  const deleteLabel = t`Delete`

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
          <Tooltip title={markAsUnreadLabel}>
            <span>
              <IconButton
                aria-label={markAsUnreadLabel}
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
          <Tooltip title={markAsReadLabel}>
            <span>
              <IconButton
                aria-label={markAsReadLabel}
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
            <Tooltip title={removeFromShelfLabel}>
              <span>
                <IconButton
                  aria-label={removeFromShelfLabel}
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
          <Tooltip title={deleteLabel}>
            <span>
              <IconButton
                aria-label={deleteLabel}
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
