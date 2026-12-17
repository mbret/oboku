import { useLingui } from "@lingui/react/macro"
import { memo, useState } from "react"
import {
  Drawer,
  List,
  ListItemText,
  ListItemIcon,
  ListItemButton,
} from "@mui/material"
import { ArrowForwardIosRounded } from "@mui/icons-material"
import { useSignalValue } from "reactjrx"
import {
  ReadingStateFilterDialog,
  shelfReadingStateFilterLabels,
} from "./ReadingStateFilterDialog"
import { libraryShelvesFiltersSignal } from "./states"
import { Checkbox } from "../../../common/Checkbox"

export const FiltersDrawer = memo(function FiltersDrawer({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { t, i18n } = useLingui()
  const [isReadingStateDialogOpened, setIsReadingStateDialogOpened] =
    useState(false)
  const { readingState: shelfReadingState, showNotInterestedCollections } =
    useSignalValue(
      libraryShelvesFiltersSignal,
      ({ readingState, showNotInterestedCollections }) => ({
        readingState,
        showNotInterestedCollections,
      }),
    )

  return (
    <>
      <Drawer anchor="bottom" open={open} onClose={onClose}>
        <div role="presentation">
          <List>
            <ListItemButton
              onClick={() => {
                setIsReadingStateDialogOpened(true)
              }}
            >
              <ListItemText
                primary={t`Reading state`}
                secondary={i18n._(
                  shelfReadingStateFilterLabels[shelfReadingState],
                )}
              />
              <ListItemIcon>
                <ArrowForwardIosRounded />
              </ListItemIcon>
            </ListItemButton>
            <ListItemButton
              onClick={() =>
                libraryShelvesFiltersSignal.update((state) => ({
                  ...state,
                  showNotInterestedCollections:
                    !state.showNotInterestedCollections,
                }))
              }
            >
              <ListItemText
                primary={t`Show not interested shelves`}
                secondary={t`Does not hide shelves which contain only not interested books`}
              />
              <ListItemIcon>
                <Checkbox selected={!!showNotInterestedCollections} />
              </ListItemIcon>
            </ListItemButton>
          </List>
        </div>
      </Drawer>
      <ReadingStateFilterDialog
        open={isReadingStateDialogOpened}
        onClose={() => setIsReadingStateDialogOpened(false)}
      />
    </>
  )
})
