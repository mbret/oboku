import { historySelectionSchema } from "../../common/selection"
import { defineHistoryOverlay } from "../../navigation/historyOverlays"

export const bookSelectionOverlay = defineHistoryOverlay(
  "book-selection",
  historySelectionSchema,
)
