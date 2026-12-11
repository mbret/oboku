import { useEffect } from "react"
import { z } from "zod"
import {
  type HistoryOverlay,
  useHistoryOverlay,
} from "../../navigation/historyOverlays"

export const historySelectionSchema = z.object({
  ids: z.array(z.string()).min(1),
})

export type HistorySelection = z.infer<typeof historySelectionSchema>

/**
 * A selection that lives in a history entry. Starting it adds an entry, back
 * ends it, and a reload or a return to the entry shows it again.
 *
 * The selection only holds items of `visibleItemIds`. Pass `undefined` while
 * the items load. Once they have loaded, a selection with no visible item
 * closes, for example when a filter hides every selected item.
 */
export function useHistorySelection<ItemId extends string>(
  overlay: HistoryOverlay<HistorySelection>,
  visibleItemIds: readonly ItemId[] | undefined,
) {
  const { value, isOpen, open, close } = useHistoryOverlay(overlay)
  const storedIdSet = new Set(value?.ids)
  const selectedIds = (visibleItemIds ?? []).filter((id) => storedIdSet.has(id))
  const selectedItems = Object.fromEntries(selectedIds.map((id) => [id, true]))
  const isSelectionMode = selectedIds.length > 0
  const isSelectionLeftWithoutVisibleItem =
    isOpen && visibleItemIds !== undefined && !isSelectionMode

  useEffect(
    function closeSelectionWithoutVisibleItem() {
      if (isSelectionLeftWithoutVisibleItem) close()
    },
    [isSelectionLeftWithoutVisibleItem, close],
  )

  function startSelection(itemId: ItemId) {
    if (storedIdSet.has(itemId)) return

    open({ ids: [...selectedIds, itemId] })
  }

  function toggleSelection(itemId: ItemId) {
    const nextIds = storedIdSet.has(itemId)
      ? selectedIds.filter((id) => id !== itemId)
      : [...selectedIds, itemId]

    if (nextIds.length === 0) {
      close()
      return
    }

    open({ ids: nextIds })
  }

  function selectAll() {
    if (!visibleItemIds?.length) return

    open({ ids: [...visibleItemIds] })
  }

  return {
    clearSelection: close,
    isSelectionMode,
    selectAll,
    selectedCount: selectedIds.length,
    selectedIds,
    selectedItems,
    startSelection,
    toggleSelection,
  }
}
