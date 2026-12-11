import type { ReactNode } from "react"
import { AppBar, styled } from "@mui/material"
import { useLayeredEscape } from "../useLayeredEscape"
import { SelectionToolbar } from "./SelectionToolbar"

const DividedAppBar = styled(AppBar)(function styleDividedAppBar({ theme }) {
  return {
    borderBottom: `1px solid ${theme.palette.divider}`,
  }
})

/**
 * The contextual action bar of a list: it takes the place of the screen's top
 * bar while items are selected. Escape and its close button call `onClose`.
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
  useLayeredEscape({
    enabled: open && !isActionPending,
    layer: "base",
    onEscape: function endSelectionOnEscape() {
      onClose()
    },
  })

  if (!open) return null

  return (
    <DividedAppBar position="static" color="default" elevation={0}>
      <SelectionToolbar
        selectionCount={selectionCount}
        totalCount={totalCount}
        isActionPending={isActionPending}
        onCancel={onClose}
        onSelectAll={onSelectAll}
        actions={actions}
      />
    </DividedAppBar>
  )
}
