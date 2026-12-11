import { useEffect } from "react"
import type { HistoryOverlay, JsonValue } from "./historyOverlay"
import { useHistoryOverlay } from "./useHistoryOverlay"

/**
 * Closes the overlay when the document it shows is removed. `document` is
 * `null` once the document is removed, and `undefined` while it loads.
 */
export function useCloseWhenRemoved<Value extends JsonValue>(
  overlay: HistoryOverlay<Value>,
  document: object | null | undefined,
) {
  const { isOpen, close } = useHistoryOverlay(overlay)
  const isShownDocumentRemoved = isOpen && document === null

  useEffect(
    function closeWhenDocumentIsRemoved() {
      if (isShownDocumentRemoved) close()
    },
    [isShownDocumentRemoved, close],
  )
}
