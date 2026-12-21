import { signal } from "reactjrx"
import type { DownloadStateFilter } from "../../../download/states"
import type {
  ListActionSorting,
  ListActionViewMode,
} from "../../../common/lists/ListActionsToolbar"

export const shelfDetailsScreenListControlsStateSignal = signal<{
  viewMode?: ListActionViewMode
  sorting?: ListActionSorting
  downloadState?: DownloadStateFilter
}>({
  // Stored under this key: a new key drops the list controls that each user saved.
  key: "collectionDetailsScreenListControlsStateSignal",
  default: {
    viewMode: "grid",
    sorting: "alpha",
  },
})
