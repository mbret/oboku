import { ConsoleLogger, type LogLevel } from "@nestjs/common"

const URL_USER_INFO = /\b([a-z][a-z\d+.-]*:\/\/)[^\s/?#]+@/gi

/** `String` throws for an object without a prototype, and calls an object's own `toString`, which can give its fields. */
const describeValue = (value: unknown) =>
  typeof value === "object" && value !== null
    ? Object.prototype.toString.call(value)
    : String(value)

const toCauseStacks = (
  cause: unknown,
  printedErrors: ReadonlySet<unknown>,
): string[] =>
  cause === undefined || printedErrors.has(cause)
    ? []
    : toStacks(cause, printedErrors)

const toStacks = (
  value: unknown,
  printedErrors: ReadonlySet<unknown> = new Set(),
): string[] =>
  value instanceof Error
    ? [
        value.stack ?? value.message,
        ...toCauseStacks(value.cause, new Set([...printedErrors, value])),
      ]
    : [describeValue(value)]

const withoutUrlUserInfo = (text: string) => text.replace(URL_USER_INFO, "$1")

const toPrintedText = (message: unknown) =>
  withoutUrlUserInfo(
    typeof message === "string"
      ? message
      : toStacks(message).join("\nCaused by: "),
  )

/**
 * Prints a logged error as its stack and the stack of each cause. It never
 * prints the error's other fields, because a field can hold a request's
 * credentials. Any other value prints as its string, and an object as its
 * tag, such as `[object Object]`. It also prints the errors that Nest logs.
 * A URL prints without its user name and password, in a message and in a
 * stack that Nest logs.
 */
export class ApiLogger extends ConsoleLogger {
  constructor(context?: string) {
    super(context ?? "", { structuredParams: false })
  }

  protected override stringifyMessage(message: unknown, logLevel: LogLevel) {
    return this.colorize(toPrintedText(this.resolveMessage(message)), logLevel)
  }

  protected override printStackTrace(stack: string | undefined) {
    if (stack === undefined) return

    super.printStackTrace(withoutUrlUserInfo(stack))
  }
}
