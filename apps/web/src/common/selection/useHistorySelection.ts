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

function keepVisibleIds<ItemId extends string>(
  ids: readonly string[] | undefined,
  visibleItemIds: readonly ItemId[] | undefined,
) {
  const idSet = new Set(ids)

  return (visibleItemIds ?? []).filter((id) => idSet.has(id))
}

function selectionOf(ids: string[]) {
  return ids.length > 0 ? { ids } : undefined
}

/**
 * A selection that lives in a history entry. Starting it adds an entry, back
 * ends it, and a reload or a return to the entry shows it again.
 *
 * The selection only holds items of `visibleItemIds`. Pass `undefined` while
 * the items load. Once they have loaded, the entry drops the items that are
 * no longer visible, and a selection with no visible item closes, for example
 * when a filter hides every selected item.
 */
export function useHistorySelection<ItemId extends string>(
  overlay: HistoryOverlay<HistorySelection>,
  visibleItemIds: readonly ItemId[] | undefined,
) {
  const { value, open, close, update } = useHistoryOverlay(overlay)
  const selectedIds = keepVisibleIds(value?.ids, visibleItemIds)
  const selectedItems = Object.fromEntries(selectedIds.map((id) => [id, true]))
  const isSelectionMode = selectedIds.length > 0

  useEffect(
    function keepOnlyVisibleItemsInEntry() {
      const hasHiddenItems =
        value !== undefined &&
        visibleItemIds !== undefined &&
        keepVisibleIds(value.ids, visibleItemIds).length < value.ids.length

      if (!hasHiddenItems) return

      update(function withVisibleItemsOnly(shownValue) {
        return selectionOf(keepVisibleIds(shownValue?.ids, visibleItemIds))
      })
    },
    [value, visibleItemIds, update],
  )

  function startSelection(itemId: ItemId) {
    update(function withItemSelected(shownValue) {
      const shownSelectedIds = keepVisibleIds(shownValue?.ids, visibleItemIds)

      return {
        ids: shownSelectedIds.includes(itemId)
          ? shownSelectedIds
          : [...shownSelectedIds, itemId],
      }
    })
  }

  function toggleSelection(itemId: ItemId) {
    update(function withItemToggled(shownValue) {
      const shownSelectedIds = keepVisibleIds(shownValue?.ids, visibleItemIds)

      return selectionOf(
        shownSelectedIds.includes(itemId)
          ? shownSelectedIds.filter((id) => id !== itemId)
          : [...shownSelectedIds, itemId],
      )
    })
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
