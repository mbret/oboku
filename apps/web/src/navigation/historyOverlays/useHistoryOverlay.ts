import { useLocation, useNavigate } from "react-router"
import { EMPTY } from "rxjs"
import {
  type HistoryOverlay,
  type JsonValue,
  type OpenOverlay,
  readCurrentHistoryEntry,
  readOpenOverlays,
  readOverlayValue,
  withOpenOverlays,
} from "./historyOverlay"
import { closeOverlaysFrom, queueHistoryChange } from "./historyWriter"

function isSameJson(value: unknown, otherValue: unknown) {
  return JSON.stringify(value) === JSON.stringify(otherValue)
}

/**
 * Reads an overlay's value from the history entry that the router renders,
 * and changes it through the history.
 *
 * The changes of every overlay run one after the other, in the order of the
 * calls. Each one acts on the entry that the browser shows when it runs, so it
 * builds on the changes before it. While a close goes back, the changes after
 * it wait until the browser shows the entry beneath.
 *
 * - `update` writes the value that `nextValueOf` returns for the value in
 *   that entry. A value opens the overlay in a new entry with the same
 *   address, or replaces the value if the overlay is already open.
 *   `undefined` closes the overlay: it goes back over its entry and over the
 *   entries of the overlays opened after it. A close of an overlay that is
 *   not open, or a value that does not change, writes nothing.
 * - `open` and `close` are `update` with a fixed result.
 *
 * An overlay whose document is removed closes itself with
 * `useCloseWhenRemoved`, so back never stays on the same screen. An action
 * that opens another screen navigates with `useLeaveScreen`.
 */
export function useHistoryOverlay<Value extends JsonValue>(
  overlay: HistoryOverlay<Value>,
) {
  const location = useLocation()
  const navigate = useNavigate()
  const value = readOverlayValue(location.state, overlay)

  function isThisOverlay({ key }: OpenOverlay) {
    return key === overlay.key
  }

  function update(
    nextValueOf: (value: Value | undefined) => Value | undefined,
  ) {
    queueHistoryChange(function updateOverlayInShownEntry() {
      const shownState = readCurrentHistoryEntry().state
      const openOverlays = readOpenOverlays(shownState)
      const overlayIndex = openOverlays.findIndex(isThisOverlay)
      const nextValue = nextValueOf(readOverlayValue(shownState, overlay))

      if (nextValue === undefined) return closeOverlaysFrom(overlayIndex)

      const isOpen = overlayIndex !== -1
      const isValueUnchanged =
        isOpen && isSameJson(openOverlays[overlayIndex]?.value, nextValue)

      if (isValueUnchanged) return EMPTY

      const nextOverlay = { key: overlay.key, value: nextValue }
      const { pathname, search, hash } = window.location

      navigate(
        { pathname, search, hash },
        {
          replace: isOpen,
          state: withOpenOverlays(
            shownState,
            isOpen
              ? openOverlays.with(overlayIndex, nextOverlay)
              : [...openOverlays, nextOverlay],
          ),
        },
      )

      return EMPTY
    })
  }

  function open(nextValue: Value) {
    update(function openWithValue() {
      return nextValue
    })
  }

  function close() {
    update(function closeOverlay() {
      return undefined
    })
  }

  return {
    value,
    isOpen: value !== undefined,
    open,
    close,
    update,
  }
}
