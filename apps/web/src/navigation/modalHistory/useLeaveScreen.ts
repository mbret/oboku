import type { MouseEvent } from "react"
import { type NavigateOptions, type To, useNavigate } from "react-router"
import { useModalHistory } from "./ModalHistory"

function isPlainClick(event: MouseEvent) {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.shiftKey
  )
}

/**
 * Navigates away from the current screen after its overlays close, so none of
 * their history entries stays behind. Use it in a tab or a navigation link
 * that stays usable while a non-modal overlay, such as a selection bar, is open.
 */
export function useLeaveScreen() {
  const navigate = useNavigate()
  const { leaveOverlays, isOverlayEntryCurrent } = useModalHistory()

  function leaveScreen(to: To, options?: NavigateOptions) {
    leaveOverlays(function navigateAwayFromScreen() {
      navigate(to, options)
    })
  }

  /**
   * The `onClick` of a `<Link>`. The link navigates on its own unless an
   * overlay owns the current entry: then the overlays close first.
   */
  function leaveScreenOnLinkClick(event: MouseEvent, to: To) {
    if (!isPlainClick(event) || !isOverlayEntryCurrent()) return

    event.preventDefault()
    leaveScreen(to)
  }

  return { leaveScreen, leaveScreenOnLinkClick }
}
