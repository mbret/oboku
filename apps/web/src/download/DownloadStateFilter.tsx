import type { MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowForwardIosRounded } from "@mui/icons-material"
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Radio,
  RadioGroup,
} from "@mui/material"
import { z } from "zod"
import { CancelButton } from "../common/forms/CancelButton"
import {
  defineHistoryOverlay,
  useHistoryOverlay,
} from "../navigation/historyOverlays"
import type { DownloadStateFilter } from "./states"

type DownloadStateFilterOption = DownloadStateFilter | "any"

const downloadStateFilterDialogOverlay = defineHistoryOverlay(
  "download-state-filter",
  z.literal(true),
)

const downloadStateFilterOptions: DownloadStateFilterOption[] = [
  "any",
  "downloaded",
  "notDownloaded",
]

const downloadStateFilterLabels: Record<
  DownloadStateFilterOption,
  MessageDescriptor
> = {
  any: msg`Any`,
  downloaded: msg({
    message: "Downloaded",
    context: "download state of books",
  }),
  notDownloaded: msg({
    message: "Not downloaded",
    context: "download state of books",
  }),
}

export function DownloadStateFilterListItem({
  downloadState,
}: {
  downloadState: DownloadStateFilter | undefined
}) {
  const { t, i18n } = useLingui()
  const { open } = useHistoryOverlay(downloadStateFilterDialogOverlay)

  return (
    <ListItemButton
      onClick={function openDownloadStateFilterDialog() {
        open(true)
      }}
    >
      <ListItemText
        primary={t`Download state`}
        secondary={i18n._(downloadStateFilterLabels[downloadState ?? "any"])}
      />
      <ListItemIcon>
        <ArrowForwardIosRounded />
      </ListItemIcon>
    </ListItemButton>
  )
}

export function DownloadStateFilterDialog({
  downloadState,
  onChange,
}: {
  downloadState: DownloadStateFilter | undefined
  onChange: (downloadState: DownloadStateFilter | undefined) => void
}) {
  const { i18n } = useLingui()
  const { isOpen, close } = useHistoryOverlay(downloadStateFilterDialogOverlay)

  return (
    <Dialog onClose={close} open={isOpen}>
      <DialogTitle>
        <Trans>Download state</Trans>
      </DialogTitle>
      <DialogContent>
        <RadioGroup
          name="download-state-filter"
          value={downloadState ?? "any"}
          onChange={function filterByPickedDownloadState(_event, value) {
            const pickedOption = downloadStateFilterOptions.find(
              (option) => option === value,
            )

            if (pickedOption) {
              onChange(pickedOption === "any" ? undefined : pickedOption)
            }

            close()
          }}
        >
          {downloadStateFilterOptions.map((option) => (
            <FormControlLabel
              key={option}
              value={option}
              control={<Radio />}
              label={i18n._(downloadStateFilterLabels[option])}
            />
          ))}
        </RadioGroup>
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={close} variant="outlined" autoFocus />
      </DialogActions>
    </Dialog>
  )
}
