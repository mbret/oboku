const MAX_ERROR_CAUSE_DEPTH = 8

/**
 * Whether `error`, or an error in its `cause` chain, `matches`. HTTP clients
 * wrap the error of a failed request in their own, sometimes twice: gaxios
 * wraps the `TypeError` of Node's `fetch`, which wraps Node's error.
 */
export const isInCauseChain = (
  error: unknown,
  matches: (error: object) => boolean,
) => {
  let current = error

  for (let depth = 0; depth < MAX_ERROR_CAUSE_DEPTH; depth++) {
    if (typeof current !== "object" || current === null) return false

    if (matches(current)) return true

    current = "cause" in current ? current.cause : undefined
  }

  return false
}
