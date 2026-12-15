import { useLocation } from "react-router"
import { queueHistoryChange } from "@oboku/react-router-navigation"
import {
  closeOverlaysFrom,
  type HistoryOverlay,
  type JsonValue,
  type OpenOverlay,
  readOpenOverlays,
  readOverlayValue,
  withOpenOverlays,
} from "./historyOverlay"

function isSameJson(value: unknown, otherValue: unknown) {
  return JSON.stringify(value) === JSON.stringify(otherValue)
}

/**
 * Reads an overlay's value from the history entry that the router renders,
 * and changes it through the history.
 *
 * Each change is a change of the app history: it runs once the changes queued
 * before it are done, on the entry that the browser shows then, so it builds
 * on them.
 *
 * - `update` writes the value that `nextValueOf` returns for the value in
 *   that entry. A value opens the overlay in a new entry with the same
 *   address. If the overlay is already open, the overlays opened after it
 *   close first, and the value replaces the one in the overlay's own entry.
 *   `undefined` closes the overlay: it goes back over its entry and over the
 *   entries of the overlays opened after it. A close of an overlay that is
 *   not open, or a value that does not change, writes nothing.
 * - `open` and `close` are `update` with a fixed result.
 *
 * An overlay whose document is removed closes itself with
 * `useCloseWhenRemoved`, so back never stays on the same screen.
 */
export function useHistoryOverlay<Value extends JsonValue>(
  overlay: HistoryOverlay<Value>,
) {
  const location = useLocation()
  const value = readOverlayValue(location.state, overlay)

  function isThisOverlay({ key }: OpenOverlay) {
    return key === overlay.key
  }

  function update(
    nextValueOf: (value: Value | undefined) => Value | undefined,
  ) {
    queueHistoryChange(async function updateOverlayInItsEntry(writer) {
      const shownState = writer.shownState
      const openOverlays = readOpenOverlays(shownState)
      const overlayIndex = openOverlays.findIndex(isThisOverlay)
      const nextValue = nextValueOf(readOverlayValue(shownState, overlay))

      if (nextValue === undefined) {
        return closeOverlaysFrom(writer, overlayIndex)
      }

      const nextOverlay = { key: overlay.key, value: nextValue }
      const isOpen = overlayIndex !== -1

      if (!isOpen) {
        return writer.pushState(
          withOpenOverlays(shownState, [...openOverlays, nextOverlay]),
        )
      }

      const isValueUnchanged = isSameJson(
        openOverlays[overlayIndex]?.value,
        nextValue,
      )

      if (isValueUnchanged) return

      const isOverlayEntryShown = await closeOverlaysFrom(
        writer,
        overlayIndex + 1,
      )

      if (!isOverlayEntryShown) return

      writer.updateState(function withNextValue(overlayEntryState) {
        return withOpenOverlays(
          overlayEntryState,
          readOpenOverlays(overlayEntryState).map(
            function replaceThisOverlay(openOverlay) {
              return isThisOverlay(openOverlay) ? nextOverlay : openOverlay
            },
          ),
        )
      })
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
