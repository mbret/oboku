import type { HTMLAttributeAnchorTarget, MouseEvent } from "react"
import { Link, type LinkProps, useLinkClickHandler } from "react-router"
import { EMPTY } from "rxjs"
import { leaveScreenThen } from "./historyWriter"

function isClickThatLinkHandles(
  event: MouseEvent,
  target: HTMLAttributeAnchorTarget | undefined,
) {
  const isPlainClick =
    event.button === 0 &&
    !event.metaKey &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.shiftKey
  const opensInThisTab = !target || target === "_self"

  return isPlainClick && opensInThisTab
}

/**
 * A `<Link>` that leaves the screen as `useLeaveScreen` does: the overlays
 * close before the link opens its destination, with the options a `<Link>`
 * would use.
 */
export function LeaveScreenLink(props: LinkProps) {
  const {
    onClick,
    to,
    target,
    reloadDocument,
    replace,
    mask,
    state,
    preventScrollReset,
    relative,
    viewTransition,
    defaultShouldRevalidate,
  } = props
  const openDestinationAsLinkDoes = useLinkClickHandler(to, {
    target,
    replace,
    mask,
    state,
    preventScrollReset,
    relative,
    viewTransition,
    defaultShouldRevalidate,
  })

  return (
    <Link
      {...props}
      onClick={function closeOverlaysBeforeLeaving(event) {
        onClick?.(event)

        const isClickToHandle =
          !event.defaultPrevented &&
          !reloadDocument &&
          isClickThatLinkHandles(event, target)

        if (!isClickToHandle) return

        event.preventDefault()
        leaveScreenThen(function openDestination() {
          openDestinationAsLinkDoes(event)

          return EMPTY
        })
      }}
    />
  )
}
