import { type NavigateOptions, type To, useNavigate } from "react-router"
import { EMPTY } from "rxjs"
import { leaveScreenThen } from "./historyWriter"

/**
 * Navigates away from the current screen once all its overlays are closed, so
 * back from the destination shows the screen without them. Only a reload on
 * the screen's entry shows them again.
 *
 * Every navigation that can start while an overlay is open goes through it,
 * or through `LeaveScreenLink`: an overlay's own actions, and the tabs and
 * links that stay usable while a non-modal overlay, such as a selection, is
 * open.
 */
export function useLeaveScreen() {
  const navigate = useNavigate()

  function leaveScreen(to: To, options?: NavigateOptions) {
    leaveScreenThen(function navigateToDestination() {
      navigate(to, options)

      return EMPTY
    })
  }

  return { leaveScreen }
}
