import type { MouseEvent } from "react"
import { Link, type LinkProps, useLocation } from "react-router"
import { readOpenOverlays } from "./historyOverlay"
import { useLeaveScreen } from "./useLeaveScreen"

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
 * A `<Link>` that leaves the screen with `useLeaveScreen`: while an overlay is
 * open, the overlays close before the link opens its destination.
 */
export function LeaveScreenLink({
  onClick,
  to,
  replace,
  state,
  ...linkProps
}: LinkProps) {
  const location = useLocation()
  const { leaveScreen } = useLeaveScreen()
  const hasOpenOverlays = readOpenOverlays(location.state).length > 0

  return (
    <Link
      {...linkProps}
      to={to}
      replace={replace}
      state={state}
      onClick={function closeOverlaysBeforeLeaving(event) {
        onClick?.(event)

        const isOverlayToClose =
          !event.defaultPrevented && isPlainClick(event) && hasOpenOverlays

        if (!isOverlayToClose) return

        event.preventDefault()
        leaveScreen(to, { replace, state })
      }}
    />
  )
}
