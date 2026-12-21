import { Drawer, List } from "@mui/material"
import { useSignalValue } from "reactjrx"
import { z } from "zod"
import {
  DownloadStateFilterDialog,
  DownloadStateFilterListItem,
} from "../../../download/DownloadStateFilter"
import {
  defineHistoryOverlay,
  useHistoryOverlay,
} from "../../../navigation/historyOverlays"
import { shelfDetailsScreenListControlsStateSignal } from "./states"

export const shelfFiltersDrawerOverlay = defineHistoryOverlay(
  "shelf-filters",
  z.literal(true),
)

export function ShelfFiltersDrawer() {
  const { isOpen, close } = useHistoryOverlay(shelfFiltersDrawerOverlay)
  const { downloadState } = useSignalValue(
    shelfDetailsScreenListControlsStateSignal,
  )

  return (
    <>
      <Drawer anchor="bottom" open={isOpen} onClose={close}>
        <List>
          <DownloadStateFilterListItem downloadState={downloadState} />
        </List>
      </Drawer>
      <DownloadStateFilterDialog
        downloadState={downloadState}
        onChange={function filterShelfByDownloadState(nextDownloadState) {
          shelfDetailsScreenListControlsStateSignal.update((state) => ({
            ...state,
            downloadState: nextDownloadState,
          }))
        }}
      />
    </>
  )
}
