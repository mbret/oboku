const toStacks = (error: unknown): string[] =>
  error instanceof Error
    ? [error.stack ?? error.message, ...toStacks(error.cause)]
    : []

const URL_USER_INFO = /\b([a-z][a-z\d+.-]*:\/\/)[^\s/?#@]+@/gi

/**
 * The stack of `error`, then the stack of each error that caused it, without
 * the user name and password of a URL in them. Only the stacks: the other
 * fields of an error can hold a request's credentials. A stack starts with
 * the message of its error, so an error's message must hold no other secret.
 */
export const toStackWithCauses = (error: unknown) =>
  toStacks(error).join("\nCaused by: ").replace(URL_USER_INFO, "$1")
