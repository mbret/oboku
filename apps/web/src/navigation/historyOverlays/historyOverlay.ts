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

/** The history state with `openOverlays` in place of its overlays. */
export function withOpenOverlays(
  historyState: unknown,
  openOverlays: OpenOverlay[],
) {
  const parsedState = historyStateSchema.safeParse(historyState)
  const otherState = parsedState.success ? parsedState.data : {}

  return { ...otherState, openOverlays }
}
