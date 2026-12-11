import { z } from "zod"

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

// react-router keeps each entry's index in its history under `idx` and its
// location state under `usr`, in the browser's history state.
const routerHistoryStateSchema = z.object({
  idx: z.number().optional(),
  usr: z.unknown(),
})

/**
 * The index and the state of the entry that the browser shows now. They can
 * be ahead of the location that React last rendered: a push or a replace
 * changes them at once, while the router renders its new location in a
 * transition. The index is the number of entries that the app can go back
 * without leaving the app.
 */
export function readCurrentHistoryEntry() {
  const routerHistoryState = routerHistoryStateSchema.safeParse(
    window.history.state,
  )

  return {
    index: routerHistoryState.data?.idx,
    state: routerHistoryState.data?.usr,
  }
}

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
