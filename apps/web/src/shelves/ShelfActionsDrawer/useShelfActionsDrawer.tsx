import { z } from "zod"
import {
  defineHistoryOverlay,
  useHistoryOverlay,
} from "../../navigation/historyOverlays"

export const shelfActionsDrawerOverlay = defineHistoryOverlay(
  "shelf-actions",
  z.object({ shelfId: z.string() }),
)

export const renameShelfDialogOverlay = defineHistoryOverlay(
  "rename-shelf",
  z.object({ shelfId: z.string() }),
)

export function useShelfActionsDrawer(shelfId: string | undefined) {
  const { open } = useHistoryOverlay(shelfActionsDrawerOverlay)

  return {
    open: function openShelfActionsDrawer() {
      if (shelfId) open({ shelfId })
    },
  }
}
