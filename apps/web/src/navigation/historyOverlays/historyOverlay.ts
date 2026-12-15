import { z } from "zod"
import {
  type LeaveScreenWriter,
  onBeforeLeaveScreen,
} from "@oboku/react-router-navigation"

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue | undefined }

/**
 * An overlay whose open state is a browser history entry: opening it adds an
 * entry with the same address, and back closes it.
 *
 * Its value is everything the overlay needs to show again after a reload, so
 * it is plain JSON, such as ids the overlay reads its data with. The browser
 * keeps the history through a reload and saves it to restore a closed tab, so
 * the value never holds a secret. `schema` checks the value read from the
 * history, which an older version of the app may have written.
 */
export type HistoryOverlay<Value extends JsonValue> = {
  key: string
  schema: z.ZodType<Value>
}

export function defineHistoryOverlay<Value extends JsonValue>(
  key: string,
  schema: z.ZodType<Value>,
): HistoryOverlay<Value> {
  return { key, schema }
}

const historyStateSchema = z.record(z.string(), z.unknown())

const openOverlaysStateSchema = z.object({
  openOverlays: z.array(z.object({ key: z.string(), value: z.unknown() })),
})

export type OpenOverlay = { key: string; value: unknown }

/** The overlays of a history entry, from the first opened to the last. */
export function readOpenOverlays(historyState: unknown): OpenOverlay[] {
  const parsedState = openOverlaysStateSchema.safeParse(historyState)

  return parsedState.success ? parsedState.data.openOverlays : []
}

/** `undefined` when the overlay is closed, or when its value is not valid. */
export function readOverlayValue<Value extends JsonValue>(
  historyState: unknown,
  overlay: HistoryOverlay<Value>,
): Value | undefined {
  const openOverlay = readOpenOverlays(historyState).find(
    ({ key }) => key === overlay.key,
  )

  if (!openOverlay) return undefined

  const parsedValue = overlay.schema.safeParse(openOverlay.value)

  return parsedValue.success ? parsedValue.data : undefined
}

export function withOpenOverlays(
  historyState: unknown,
  openOverlays: OpenOverlay[],
) {
  const parsedState = historyStateSchema.safeParse(historyState)
  const otherState = parsedState.success ? parsedState.data : {}

  return { ...otherState, openOverlays }
}

function countOverlaysFrom(
  writer: LeaveScreenWriter,
  firstIndexToClose: number,
) {
  const openOverlayCount = readOpenOverlays(writer.shownState).length
  const isOpenOverlayIndex =
    firstIndexToClose >= 0 && firstIndexToClose < openOverlayCount

  return isOpenOverlayIndex ? openOverlayCount - firstIndexToClose : 0
}

/**
 * Goes back over the entry of the overlay at `firstIndexToClose` in the entry
 * that the browser shows, and over the entries of the overlays opened after
 * it. An index of no open overlay, such as `-1`, closes nothing.
 *
 * It resolves `true` when the browser shows the entry beneath those overlays,
 * or when nothing closes, and `false` when another navigation took the
 * browser elsewhere. It throws when the app has no entry beneath them.
 */
export async function closeOverlaysFrom(
  writer: LeaveScreenWriter,
  firstIndexToClose: number,
) {
  const overlayCountToClose = countOverlaysFrom(writer, firstIndexToClose)

  if (overlayCountToClose === 0) return true

  const hasAppEntryBeneathOverlays =
    writer.shownEntry.index >= overlayCountToClose

  if (!hasAppEntryBeneathOverlays) {
    throw new Error(
      `The app has no entry ${overlayCountToClose} back in the history`,
    )
  }

  return writer.go(-overlayCountToClose)
}

onBeforeLeaveScreen(async function closeOverlaysOfLeftScreen(writer) {
  const hasAppEntryBeneathOverlays =
    writer.shownEntry.index >= countOverlaysFrom(writer, 0)

  // The browser drops the oldest entries of a long history. The destination
  // then opens over the overlays' entries, rather than not at all.
  if (!hasAppEntryBeneathOverlays) return

  const isScreenEntryShown = await closeOverlaysFrom(writer, 0)

  // The push or the replace runs after the hooks whatever they return: only a
  // throw stops it.
  if (!isScreenEntryShown) {
    throw new Error(
      "Another navigation took the browser away from the screen it leaves",
    )
  }
})
