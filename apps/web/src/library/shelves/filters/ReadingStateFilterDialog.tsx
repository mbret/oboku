import type { MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  Radio,
  RadioGroup,
} from "@mui/material"
import { memo } from "react"
import { type SignalValue, useSignalValue } from "reactjrx"
import { libraryShelvesFiltersSignal } from "./states"
import { CancelButton } from "../../../common/forms/CancelButton"

type State = SignalValue<typeof libraryShelvesFiltersSignal>
type ReadingState = State["readingState"]

export const shelfReadingStateFilterLabels: Record<
  ReadingState,
  MessageDescriptor
> = {
  any: msg`Any`,
  ongoing: msg`Ongoing`,
  finished: msg`Finished`,
}

export const ReadingStateFilterDialog = memo(function ReadingStateFilterDialog({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { i18n } = useLingui()
  const state = useSignalValue(libraryShelvesFiltersSignal)
  const readingStates = ["any", "ongoing", "finished"] as ReadingState[]

  return (
    <Dialog onClose={onClose} open={open}>
      <DialogTitle>
        <Trans>Reading state</Trans>
      </DialogTitle>
      <DialogContent>
        <FormControl>
          <RadioGroup
            name="shelf-state-radio-group"
            value={state.readingState}
            onChange={(event) => {
              libraryShelvesFiltersSignal.update((state) => ({
                ...state,
                readingState: event.target.value as ReadingState,
              }))
              onClose()
            }}
          >
            {readingStates.map((readingState) => (
              <FormControlLabel
                key={readingState}
                value={readingState}
                control={<Radio />}
                label={i18n._(shelfReadingStateFilterLabels[readingState])}
              />
            ))}
          </RadioGroup>
        </FormControl>
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={onClose} variant="outlined" autoFocus />
      </DialogActions>
    </Dialog>
  )
})
