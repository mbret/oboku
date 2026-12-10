import type { ReactNode } from "react"
import { AppBar, styled } from "@mui/material"
import { useDismissibleOverlay } from "../../navigation/modalHistory"
import { useLayeredEscape } from "../useLayeredEscape"
import { SelectionToolbar } from "./SelectionToolbar"

const DividedAppBar = styled(AppBar)(function styleDividedAppBar({ theme }) {
  return {
    borderBottom: `1px solid ${theme.palette.divider}`,
  }
})

/**
 * The contextual action bar of a list: it takes the place of the screen's top
 * bar while items are selected. The back button and Escape end the selection.
 *
 * Keep it mounted and drive it with `open`. If it unmounts while open, its
 * history entry stays, and the next back press stays on the same screen.
 */
export function SelectionAppBar({
  open,
  selectionCount,
  totalCount,
  isActionPending,
  onClose,
  onSelectAll,
  actions,
}: {
  open: boolean
  selectionCount: number
  totalCount: number
  isActionPending: boolean
  onClose: () => void
  onSelectAll: () => void
  actions: ReactNode
}) {
  const { close } = useDismissibleOverlay({ open, onClose })

  useLayeredEscape({
    enabled: open && !isActionPending,
    layer: "base",
    onEscape: function endSelectionOnEscape() {
      close()
    },
  })

  if (!open) return null

  return (
    <DividedAppBar position="static" color="default" elevation={0}>
      <SelectionToolbar
        selectionCount={selectionCount}
        totalCount={totalCount}
        isActionPending={isActionPending}
        onCancel={function endSelection() {
          close()
        }}
        onSelectAll={onSelectAll}
        actions={actions}
      />
    </DividedAppBar>
  )
}
