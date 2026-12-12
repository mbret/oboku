const toStacks = (error: unknown): string[] =>
  error instanceof Error
    ? [error.stack ?? error.message, ...toStacks(error.cause)]
    : []

/**
 * The stack of `error`, then the stack of each error that caused it. Only the
 * stacks: the other fields of an error can hold a request's credentials.
 */
export const toStackWithCauses = (error: unknown) =>
  toStacks(error).join("\nCaused by: ")
