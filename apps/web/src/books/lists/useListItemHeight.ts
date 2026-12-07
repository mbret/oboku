import { useTheme } from "@mui/material"
import type { ListActionViewMode } from "../../common/lists/ListActionsToolbar"
import { useWindowSize } from "react-use"

const LIST_COVER_HEIGHT = 200
const COMPACT_COVER_HEIGHT = 80

export const useListItemHeight = ({
  viewMode,
  density,
}: {
  viewMode: ListActionViewMode
  density: "large" | "dense"
}) => {
  const theme = useTheme()
  const windowSize = useWindowSize()
  const densityMultiplier = density === "dense" ? 0.8 : 1

  const rowMargin =
    (windowSize.width > theme.breakpoints.values.sm ? 15 : 10) *
    densityMultiplier

  const listItemHeight =
    (LIST_COVER_HEIGHT * theme.custom.coverAverageRatio + rowMargin) *
    densityMultiplier

  const compactItemHeight =
    (COMPACT_COVER_HEIGHT * theme.custom.coverAverageRatio + rowMargin) *
    densityMultiplier

  const itemHeight =
    viewMode === "grid" || viewMode === "horizontal"
      ? undefined
      : viewMode === "list"
        ? listItemHeight
        : compactItemHeight

  const itemMargin =
    viewMode === "grid" || viewMode === "horizontal" ? 0 : rowMargin

  return { itemHeight, itemMargin }
}
