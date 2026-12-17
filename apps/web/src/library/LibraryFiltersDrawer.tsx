import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import Dialog from "@mui/material/Dialog"
import {
  DialogTitle,
  Drawer,
  List,
  ListItemText,
  ListItemIcon,
  DialogActions,
  Button,
  ListItemButton,
} from "@mui/material"
import { ArrowForwardIosRounded } from "@mui/icons-material"
import { readingStateLabels, useToggleTag } from "./helpers"
import { useTagIds } from "../tags/helpers"
import { ReadingStateState } from "@oboku/shared"
import { DownloadState } from "../download/states"
import { TagsSelectionDialog } from "../tags/TagsSelectionDialog"
import { useSignalValue } from "reactjrx"
import { libraryStateSignal } from "./books/states"
import { Checkbox } from "../common/Checkbox"
import { formatList } from "../books/details/metadataProvider/formatters"

export const LibraryFiltersDrawer = ({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) => {
  const { t, i18n } = useLingui()
  const [isTagsDialogOpened, setIsTagsDialogOpened] = useState(false)
  const [isReadingStateDialogOpened, setIsReadingStateDialogOpened] =
    useState(false)
  const { data: tags = [] } = useTagIds()
  const library = useSignalValue(libraryStateSignal)
  const selectedTags = library.tags
  const toggleTag = useToggleTag()

  return (
    <>
      <Drawer
        anchor="bottom"
        open={open}
        onClose={onClose}
        transitionDuration={0}
      >
        <div role="presentation">
          <List>
            <ListItemButton onClick={() => setIsTagsDialogOpened(true)}>
              <ListItemText
                primary={t`Tags`}
                secondary={
                  (selectedTags?.length || 0) > 0
                    ? t`You have selected tags`
                    : t`Any`
                }
              />
              <ListItemIcon>
                <ArrowForwardIosRounded />
              </ListItemIcon>
            </ListItemButton>
            <ListItemButton onClick={() => setIsReadingStateDialogOpened(true)}>
              <ListItemText
                primary={t`Reading state`}
                secondary={
                  formatList(
                    library.readingStates.map((readingState) =>
                      i18n._(readingStateLabels[readingState]),
                    ),
                  ) ?? t`Any`
                }
              />
              <ListItemIcon>
                <ArrowForwardIosRounded />
              </ListItemIcon>
            </ListItemButton>
            <ListItemButton
              onClick={() =>
                libraryStateSignal.update((state) => ({
                  ...state,
                  downloadState:
                    library.downloadState === DownloadState.Downloaded
                      ? undefined
                      : DownloadState.Downloaded,
                }))
              }
            >
              <ListItemText primary={t`Only show downloaded`} />
              <ListItemIcon>
                <Checkbox
                  selected={library.downloadState === DownloadState.Downloaded}
                />
              </ListItemIcon>
            </ListItemButton>
            <ListItemButton
              onClick={() =>
                libraryStateSignal.update((state) => ({
                  ...state,
                  isNotInterested:
                    library.isNotInterested === "only"
                      ? ("hide" as const)
                      : ("only" as const),
                }))
              }
            >
              <ListItemText primary={t`Only show not interested books`} />
              <ListItemIcon>
                <Checkbox selected={library.isNotInterested === "only"} />
              </ListItemIcon>
            </ListItemButton>
          </List>
        </div>
      </Drawer>
      <TagsSelectionDialog
        hasBackNavigation
        open={isTagsDialogOpened}
        onClose={() => setIsTagsDialogOpened(false)}
        data={tags}
        selected={(tagId) => !!library.tags?.find((item) => item === tagId)}
        onItemClick={({ id }) => {
          toggleTag(id)
        }}
      />
      <ReadingStateDialog
        open={isReadingStateDialogOpened}
        onClose={() => setIsReadingStateDialogOpened(false)}
      />
    </>
  )
}

const ReadingStateDialog = ({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) => {
  const { i18n } = useLingui()
  const library = useSignalValue(libraryStateSignal)
  const readingStates = [
    ReadingStateState.NotStarted,
    ReadingStateState.Reading,
    ReadingStateState.Finished,
  ]

  return (
    <Dialog onClose={onClose} aria-labelledby="simple-dialog-title" open={open}>
      <DialogTitle>
        <Trans>Reading state</Trans>
      </DialogTitle>
      {readingStates.map((readingState) => (
        <ListItemButton
          key={readingState}
          onClick={() => {
            if (library.readingStates.includes(readingState)) {
              libraryStateSignal.update((state) => ({
                ...state,
                readingStates: library.readingStates.filter(
                  (s) => s !== readingState,
                ),
              }))
            } else {
              libraryStateSignal.update((state) => ({
                ...state,
                readingStates: [...library.readingStates, readingState],
              }))
            }
          }}
        >
          <ListItemText primary={i18n._(readingStateLabels[readingState])} />
          <Checkbox selected={library.readingStates.includes(readingState)} />
        </ListItemButton>
      ))}
      <DialogActions>
        <Button onClick={onClose} color="primary" autoFocus>
          <Trans>Ok</Trans>
        </Button>
      </DialogActions>
    </Dialog>
  )
}
