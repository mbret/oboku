import { useTheme } from "@mui/material"
import type { ListActionViewMode } from "../../common/lists/ListActionsToolbar"
import { useWindowSize } from "react-use"

const LIST_ROW_CONTENT_HEIGHT = 128
const COMPACT_ROW_CONTENT_HEIGHT = 52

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
    (LIST_ROW_CONTENT_HEIGHT + rowMargin) * densityMultiplier

  const compactItemHeight =
    (COMPACT_ROW_CONTENT_HEIGHT + rowMargin) * densityMultiplier

  const itemHeight =
    viewMode === "grid" || viewMode === "horizontal"
      ? undefined
      : viewMode === "list"
        ? listItemHeight
        : compactItemHeight

  return { itemHeight }
}
