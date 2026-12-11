import { useRef } from "react"
import { type Location, useLocation, useNavigate } from "react-router"
import { useLiveRef } from "reactjrx"
import { type OpenOverlay, readOpenOverlays } from "./historyOverlay"

/**
 * Closes overlays of the latest history entry: it goes back over the entry of
 * the first overlay that `isFirstToClose` matches and over the entries of the
 * overlays opened after it, then runs `next` once the browser shows the entry
 * beneath. If no overlay matches, it runs `next` at once.
 *
 * It needs a browser history (`BrowserRouter`).
 */
export function useCloseOverlaysThen() {
  const navigate = useNavigate()
  const latestLocationRef = useLiveRef(useLocation())
  // `navigate(-1)` is async: until the router shows the entry beneath, the
  // latest location still holds the overlays, and a second close would go back
  // one entry too many.
  const locationBeingLeftRef = useRef<Location | undefined>(undefined)

  return function closeOverlaysThen(
    isFirstToClose: (openOverlay: OpenOverlay) => boolean,
    next?: () => void,
  ) {
    const latestLocation = latestLocationRef.current
    const openOverlays = readOpenOverlays(latestLocation.state)
    const firstIndexToClose = openOverlays.findIndex(isFirstToClose)

    if (firstIndexToClose === -1) {
      next?.()
      return
    }

    const isAlreadyLeavingLocation =
      locationBeingLeftRef.current === latestLocation

    if (isAlreadyLeavingLocation) return

    locationBeingLeftRef.current = latestLocation

    if (next) {
      window.addEventListener(
        "popstate",
        function runOnceBrowserShowsEntryBeneath() {
          next()
        },
        { once: true },
      )
    }

    navigate(-(openOverlays.length - firstIndexToClose))
  }
}
