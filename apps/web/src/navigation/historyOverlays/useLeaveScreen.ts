import { type NavigateOptions, type To, useNavigate } from "react-router"
import { useCloseOverlaysThen } from "./useCloseOverlaysThen"

function isAnyOverlay() {
  return true
}

/**
 * Navigates away from the current screen once all its overlays are closed.
 * Leaving a screen ends its overlays: back from the destination shows the
 * screen without them, and only a reload on the screen's entry shows them
 * again.
 *
 * Every navigation that can start while an overlay is open goes through it,
 * or through `LeaveScreenLink`: an overlay's own actions, and the tabs and
 * links that stay usable while a non-modal overlay, such as a selection, is
 * open.
 */
export function useLeaveScreen() {
  const navigate = useNavigate()
  const closeOverlaysThen = useCloseOverlaysThen()

  function leaveScreen(to: To, options?: NavigateOptions) {
    closeOverlaysThen(isAnyOverlay, function navigateAwayFromScreen() {
      navigate(to, options)
    })
  }

  return { leaveScreen }
}
