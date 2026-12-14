/** `String` throws for an object without a prototype, and calls an object's own `toString`, which can give its fields. */
const describeThrownValue = (value: unknown) =>
  typeof value === "object" && value !== null
    ? Object.prototype.toString.call(value)
    : String(value)

const toStacks = (error: unknown): string[] => {
  if (error instanceof Error) {
    return [error.stack ?? error.message, ...toStacks(error.cause)]
  }

  return error === undefined ? [] : [describeThrownValue(error)]
}

const URL_USER_INFO = /\b([a-z][a-z\d+.-]*:\/\/)[^\s/?#]+@/gi

/**
 * The stack of `error`, then the stack of each error that caused it, without
 * the user name and password of a URL in them. Only the stacks: the other
 * fields of an error can hold a request's credentials. A stack starts with
 * the message of its error, so an error's message must hold no other secret.
 * A thrown value that is not an error reads as its string, and an object
 * as its tag, such as `[object Object]`.
 */
export const toStackWithCauses = (error: unknown) =>
  toStacks(error).join("\nCaused by: ").replace(URL_USER_INFO, "$1")
