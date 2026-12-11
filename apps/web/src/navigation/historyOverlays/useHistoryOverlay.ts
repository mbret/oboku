import { type Location, useLocation, useNavigate } from "react-router"
import { useLiveRef } from "reactjrx"
import {
  type HistoryOverlay,
  type JsonValue,
  type OpenOverlay,
  readOpenOverlays,
  readOverlayValue,
  withOpenOverlays,
} from "./historyOverlay"
import { useCloseOverlaysThen } from "./useCloseOverlaysThen"

function toCurrentAddress({ pathname, search, hash }: Location) {
  return { pathname, search, hash }
}

/**
 * Reads an overlay's value from the current history entry, and opens and
 * closes the overlay through the history. Each function reads the latest
 * location when it runs, so a callback that runs after the user has left the
 * overlay changes nothing.
 *
 * - `open` adds an entry with the same address that holds the value. If the
 *   overlay is already open, it replaces the value instead.
 * - `close` goes back over the overlay's entry, and over the entries of the
 *   overlays opened after it.
 *
 * An overlay whose data no longer exists closes itself with `close`, so back
 * never stays on the same screen. An action that opens another screen
 * navigates with `useLeaveScreen`.
 */
export function useHistoryOverlay<Value extends JsonValue>(
  overlay: HistoryOverlay<Value>,
) {
  const location = useLocation()
  const navigate = useNavigate()
  const latestLocationRef = useLiveRef(location)
  const closeOverlaysThen = useCloseOverlaysThen()
  const value = readOverlayValue(location.state, overlay)

  function readLatestOpenOverlays() {
    return readOpenOverlays(latestLocationRef.current.state)
  }

  function writeOpenOverlays(
    openOverlays: OpenOverlay[],
    { replace }: { replace: boolean },
  ) {
    const latestLocation = latestLocationRef.current

    navigate(toCurrentAddress(latestLocation), {
      replace,
      state: withOpenOverlays(latestLocation.state, openOverlays),
    })
  }

  function open(nextValue: Value) {
    const openOverlays = readLatestOpenOverlays()
    const isAlreadyOpen = openOverlays.some(({ key }) => key === overlay.key)

    if (isAlreadyOpen) {
      writeOpenOverlays(
        openOverlays.map(function withNextValue(openOverlay) {
          return openOverlay.key === overlay.key
            ? { key: overlay.key, value: nextValue }
            : openOverlay
        }),
        { replace: true },
      )
      return
    }

    writeOpenOverlays(
      [...openOverlays, { key: overlay.key, value: nextValue }],
      {
        replace: false,
      },
    )
  }

  function close() {
    closeOverlaysThen(function isThisOverlay({ key }) {
      return key === overlay.key
    })
  }

  return {
    value,
    isOpen: value !== undefined,
    open,
    close,
  }
}
